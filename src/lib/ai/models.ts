/** Which Claude model does which job, and what it costs. Client-safe: no keys, no calls. */
export type ModelId = "claude-opus-5-6" | "claude-sonnet-5-6" | "claude-haiku-5-5";
export type AiKind = "hints" | "check";

export interface Usage {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

export const MODELS: Record<AiKind, ModelId> = { hints: "claude-sonnet-5-6", check: "claude-opus-5-6" };
/** Reads what the checker wrote and stops a comment that gives the correction away. */
export const GUARD_MODEL: ModelId = "claude-haiku-5-5";
export const KIND_LABEL: Record<AiKind, string> = { hints: "רמזים", check: "בדיקת פתרון" };
/** Colour follows the task, so it stays the same whatever else is on the chart. */
export const KIND_COLOR: Record<AiKind, string> = { hints: "var(--c-blue)", check: "var(--c-orange)" };

type Price = Usage;
/** USD per million tokens (platform.claude.com/docs/en/about-claude/pricing, 22.12.2026). */
const PRICE: Record<ModelId, Price> = {
  "claude-opus-5-6": { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  "claude-sonnet-5-6": { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
};
/** Haiku's price for prompts over 100k tokens. */
const HAIKU_LONG: Price = { input: 0.5, output: 2.5, cacheWrite: 0.625, cacheRead: 0.05 };

export function costUsd(model: ModelId, u: Usage): number {
  const p = model === "claude-haiku-5-5" && u.input + u.cacheWrite + u.cacheRead > 100_000 ? HAIKU_LONG : PRICE[model];
  return (u.input * p.input + u.output * p.output + u.cacheWrite * p.cacheWrite + u.cacheRead * p.cacheRead) / 1e6;
}
