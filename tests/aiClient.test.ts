import { describe, expect, it, vi } from "vitest";
import { BadAnswer, Refused, makeClaude, type Ask } from "@/lib/ai/client";

const ask: Ask = { model: "claude-sonnet-5-6", system: "rules", pdfUrl: "https://x.test/a.pdf", text: "go", schema: { type: "object" }, maxTokens: 500 };
const usage = { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 3, cache_read_input_tokens: null };
const sdk = (r: object) => {
  const create = vi.fn(async (_body: unknown) => ({ usage, stop_reason: "end_turn", content: [{ type: "text", text: '{"a":1}' }], ...r }));
  return { create, claude: makeClaude({ messages: { create } }) };
};

describe("makeClaude", () => {
  it("sends cached rules, the PDF before the text, and the schema", async () => {
    const { create, claude } = sdk({});
    const r = await claude(ask);
    expect(r).toEqual({ data: { a: 1 }, usage: { input: 10, output: 5, cacheWrite: 3, cacheRead: 0 } });
    expect(create.mock.calls[0][0]).toMatchObject({
      model: "claude-sonnet-5-6",
      max_tokens: 500,
      system: [{ type: "text", text: "rules", cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: [{ type: "document", source: { type: "url", url: "https://x.test/a.pdf" } }, { type: "text", text: "go" }] }],
      output_config: { format: { type: "json_schema", schema: { type: "object" } } },
    });
  });
  it("gives up at the caller's limit, which comes before the SDK's own timeout (that one would send it again)", async () => {
    const { create, claude } = sdk({});
    await claude({ ...ask, waitMs: 5000 });
    const o = (create.mock.calls[0] as unknown[])[1] as { signal: AbortSignal; timeout: number };
    expect(o.signal).toBeInstanceOf(AbortSignal);
    expect(o.timeout).toBeGreaterThan(5000);
  });
  it("sends several PDFs in order, caches them after the last one, and passes the effort", async () => {
    const { create, claude } = sdk({});
    await claude({ ...ask, pdfUrl: undefined, pdfUrls: ["https://x.test/a.pdf", "https://x.test/b.pdf"], effort: "high" });
    const body = create.mock.calls[0][0] as { messages: { content: object[] }[]; output_config: object };
    expect(body.messages[0].content).toEqual([
      { type: "document", source: { type: "url", url: "https://x.test/a.pdf" } },
      { type: "document", source: { type: "url", url: "https://x.test/b.pdf" }, cache_control: { type: "ephemeral" } },
      { type: "text", text: "go" },
    ]);
    expect(body.output_config).toMatchObject({ effort: "high" });
  });
  it("sends the text and pictures of a Word file after the sheet, cached at the end", async () => {
    const { create, claude } = sdk({});
    await claude({ ...ask, pdfUrl: undefined, pdfUrls: ["https://x.test/a.pdf"], parts: [{ text: "[1] א" }, { image: { mediaType: "image/png", data: "AAA=" } }] });
    expect((create.mock.calls[0][0] as { messages: { content: object[] }[] }).messages[0].content).toEqual([
      { type: "document", source: { type: "url", url: "https://x.test/a.pdf" } },
      { type: "text", text: "[1] א" },
      { type: "image", source: { type: "base64", media_type: "image/png", data: "AAA=" }, cache_control: { type: "ephemeral" } },
      { type: "text", text: "go" },
    ]);
  });
  it("turns thinking on only when asked, and tells a refusal and its reason apart from a bad answer", async () => {
    const { create, claude } = sdk({});
    await claude({ ...ask, think: true });
    await claude(ask);
    expect(create.mock.calls[0][0]).toMatchObject({ thinking: { type: "adaptive" } });
    expect(create.mock.calls[1][0]).not.toHaveProperty("thinking");
    const e = await sdk({ stop_reason: "refusal", content: [], stop_details: { category: "reasoning_extraction", explanation: "why" } }).claude(ask).catch((x) => x);
    expect(e).toBeInstanceOf(Refused);
    expect(e.message).toContain("reasoning_extraction");
  });
  it("skips thinking blocks", async () => {
    const { claude } = sdk({ content: [{ type: "thinking", thinking: "…" }, { type: "text", text: '{"a":2}' }] });
    expect((await claude(ask)).data).toEqual({ a: 2 });
  });
  it.each([{ stop_reason: "max_tokens" }, { stop_reason: "refusal" }, { content: [{ type: "text", text: "sorry" }] }, { content: [] }])("a cut, refused or non-JSON answer is a BadAnswer that still carries its cost: %o", async (r) => {
    const e = await sdk(r).claude(ask).catch((x) => x);
    expect(e).toBeInstanceOf(BadAnswer);
    expect(e.usage).toEqual({ input: 10, output: 5, cacheWrite: 3, cacheRead: 0 });
  });
});
