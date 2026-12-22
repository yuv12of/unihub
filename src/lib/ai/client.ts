import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ModelId, Usage } from "@/lib/ai/models";
import type { DocxBlock } from "@/lib/docxText";

/** One focused question to Claude, answered as JSON. The only file that reads ANTHROPIC_API_KEY. */
export interface Ask {
  model: ModelId;
  system: string;
  /** a signed link; Claude's servers fetch the PDF themselves */
  pdfUrl?: string;
  /** several documents instead, in this order: links to PDFs, then text and pictures. They are cached for 5 minutes, for calls with the same system and schema */
  pdfUrls?: string[];
  parts?: DocxBlock[];
  /** how hard to think; the model's default when left out. Thinking counts toward maxTokens */
  effort?: "low" | "medium" | "high";
  /** let Claude think first, as much as the question needs (adaptive thinking). The thinking isn't returned or kept */
  think?: boolean;
  text: string;
  schema: Record<string, unknown>;
  maxTokens: number;
  /** how long the caller can wait, retries included */
  waitMs?: number;
}
export type Claude = (a: Ask) => Promise<{ data: unknown; usage: Usage }>;

/** Claude answered, and it cost money, but the answer can't be used (cut short, refused, not JSON). */
export class BadAnswer extends Error {
  constructor(
    why: string,
    public usage: Usage,
  ) {
    super(why);
  }
}

/**
 * Claude declined. Asking the same thing again gives the same answer, and may cost again. One known
 * reason is ours to fix: a prompt that asks for its reasoning inside the answer ("reasoning_extraction").
 */
export class Refused extends BadAnswer {}

interface Reply {
  stop_details?: { category?: string | null; explanation?: string | null } | null;
  stop_reason: string | null;
  content: { type: string; text?: string }[];
  usage: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };
}
type Sdk = { messages: { create: (body: Anthropic.MessageCreateParamsNonStreaming, options?: { signal?: AbortSignal; timeout?: number }) => PromiseLike<unknown> } };
const WAIT = 270_000;
const CACHED = { cache_control: { type: "ephemeral" as const } };

export function makeClaude(sdk: Sdk): Claude {
  return async (a) => {
    const urls = a.pdfUrls ?? (a.pdfUrl ? [a.pdfUrl] : []);
    const r = (await sdk.messages.create({
      model: a.model,
      max_tokens: a.maxTokens,
      ...(a.think && { thinking: { type: "adaptive" as const } }),
      system: [{ type: "text", text: a.system, cache_control: { type: "ephemeral" } }],
      messages: [
        {
          role: "user",
          content: [...urls.map((url, i) => ({
              type: "document" as const,
              source: { type: "url" as const, url },
              ...(a.pdfUrls && !a.parts?.length && i === urls.length - 1 && CACHED),
            })), ...(a.parts ?? []).map((p, i, all) => ({
              ...("text" in p ? { type: "text" as const, text: p.text } : { type: "image" as const, source: { type: "base64" as const, media_type: p.image.mediaType, data: p.image.data } }),
              ...(i === all.length - 1 && CACHED),
            })), { type: "text" as const, text: a.text }],
        },
      ],
      output_config: { ...(a.effort && { effort: a.effort }), format: { type: "json_schema", schema: a.schema } },
    }, { signal: AbortSignal.timeout(a.waitMs ?? WAIT), timeout: (a.waitMs ?? WAIT) + 60_000 })) as Reply;
    const usage: Usage = {
      input: r.usage.input_tokens,
      output: r.usage.output_tokens,
      cacheWrite: r.usage.cache_creation_input_tokens ?? 0,
      cacheRead: r.usage.cache_read_input_tokens ?? 0,
    };
    if (r.stop_reason === "refusal") throw new Refused(`refused: ${r.stop_details?.category ?? "no category"}: ${r.stop_details?.explanation ?? ""}`, usage);
    if (r.stop_reason !== "end_turn") throw new BadAnswer(`stopped: ${r.stop_reason}`, usage);
    const text = r.content.map((c) => (c.type === "text" ? (c.text ?? "") : "")).join("");
    try {
      return { data: JSON.parse(text) as unknown, usage };
    } catch {
      throw new BadAnswer("not JSON", usage);
    }
  };
}

/** Null when the key isn't set: requests then simply wait for the scheduled task. */
export function claude(): Claude | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  // The SDK retries busy errors twice by itself. It would also re-send after its own timeout, and pay
  // again, so our signal always gives up first.
  return apiKey ? makeClaude(new Anthropic({ apiKey, maxRetries: 2 })) : null;
}
