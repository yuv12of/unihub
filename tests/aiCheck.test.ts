import { describe, expect, it, vi } from "vitest";
import { PLAIN, batches, makeCheckHandler, type CheckComment, type CheckDraft, type CheckJob } from "@/lib/ai/check";
import { BadAnswer, type Ask } from "@/lib/ai/client";
import { Unreadable } from "@/lib/ai/run";
import type { PartResult } from "@/lib/solutionCheck";

const usage = { input: 1, output: 1, cacheWrite: 0, cacheRead: 0 };
const subject = { course: "20109", semester: "2027א", n: "05" };
type V = "right" | "problem" | "missing" | "unclear";
const part = (p: string, verdict: V, comment = "על מה זה נשען?", lost = 40) => ({ part: p, points: 0, verdict, problems: verdict === "problem" ? [{ page: 1, line: "x = 1", kind: "gap", lost, comment }] : [] });

/** `first` and `second` say what each look finds; `gives` which comments the guard stops. */
function setup(o: { parts?: string[]; first?: Record<string, V>; second?: Record<string, V>; gives?: (text: string) => boolean; guardFails?: boolean; job?: Partial<CheckJob> | null; draft?: CheckDraft; replaced?: boolean; fail?: (a: Ask, nth: number) => Error | undefined; comment?: string }) {
  const parts = o.parts ?? Object.keys(o.first ?? {});
  const saved = { results: [] as PartResult[], comments: [] as CheckComment[], drafts: [] as CheckDraft[], done: 0 };
  let nth = 0;
  const ask = vi.fn(async (a: Ask) => {
    const e = o.fail?.(a, ++nth);
    if (e) throw e;
    if (!a.pdfUrls) {
      if (o.guardFails) throw new BadAnswer("cut", usage);
      const list = JSON.parse(a.text) as { id: number; comment: string }[];
      return { data: { comments: list.map((c) => ({ id: c.id, gives: o.gives?.(c.comment) ?? false })) }, usage };
    }
    const want = JSON.parse(a.text.match(/\[.*\]/)![0]) as string[];
    const says = strict(a) ? o.second : o.first;
    const data = { parts: want.filter((p) => says?.[p]).map((p) => part(p, says![p], o.comment)) };
    return { data, usage };
  });
  const job: CheckJob = { id: "r", solutionPath: "p", solution: { pdf: "https://x.test/sol.pdf" }, sheetUrl: "https://x.test/sheet.pdf", sheet: parts.map((p) => ({ part: p, points: null })), draft: o.draft ?? { first: [], second: [] }, ...o.job };
  const handler = makeCheckHandler({
    job: async () => (o.job === null ? null : job),
    saveDraft: async (_j, d) => void saved.drafts.push(structuredClone(d)),
    save: async (_u, _j, results, comments) => {
      if (o.replaced) return false;
      Object.assign(saved, { results, comments, done: saved.done + 1 });
      return true;
    },
  });
  return { ask, saved, run: () => handler({ userId: "u", subject, ask }) };
}
const strict = (a: Ask) => a.text.startsWith("Read this as the strict grader");
const asked = (a: Ask) => a.text.match(/\[.*\]/)?.[0];

describe("the check handler", () => {
  it("looks at every part twice, right ones included: a missed mistake can't be found otherwise", async () => {
    const s = setup({ first: { "1": "right", "2": "right" }, second: { "1": "right", "2": "problem" } });
    expect(await s.run()).toMatchObject({ url: "/courses/20109/assignment/05?tool=review" });
    expect(s.ask.mock.calls.slice(0, 2).map((c) => asked(c[0]))).toEqual(['["1","2"]', '["1","2"]']);
    expect(s.ask.mock.calls[0][0].pdfUrls).toEqual(["https://x.test/sheet.pdf", "https://x.test/sol.pdf"]);
    expect(s.saved.results.map((r) => r.state)).toEqual(["right", "look"]);
    // Claude thinks before it answers, and isn't asked to write its thinking into the answer: that gets refused
    expect(s.ask.mock.calls[0][0].think).toBe(true);
    expect(Object.keys((s.ask.mock.calls[0][0].schema as { properties: { parts: { items: { properties: object } } } }).properties.parts.items.properties)).toEqual(["part", "points", "verdict", "problems"]);
  });
  it("the second look isn't told what the first one found, and reads the documents from the cache", async () => {
    const s = setup({ first: { "1": "right", "2": "problem", "3": "problem", "4": "missing" }, second: { "1": "right", "2": "problem", "3": "right", "4": "missing" } });
    await s.run();
    const calls = s.ask.mock.calls.map((c) => c[0]).filter((c) => c.pdfUrls);
    const a = calls[0];
    const b = calls.find(strict)!;
    expect(calls.filter(strict).map(asked)).toEqual(['["1","2","3"]', '["4"]']);
    expect([b.system, b.schema, b.effort, b.pdfUrls]).toEqual([a.system, a.schema, a.effort, a.pdfUrls]);
    expect(s.saved.results.map((r) => r.state)).toEqual(["right", "problem", "look", "missing"]);
    expect(s.saved.comments.map((c) => [c.part, c.tag, c.sure])).toEqual([["2", "gap", true], ["3", "gap", false], ["4", "missing", true]]);
  });
  it("asks again about a part the first answer skipped", async () => {
    const s = setup({ parts: ["1", "2"], first: { "1": "right" }, second: { "1": "right", "2": "right" } });
    await s.run();
    expect(s.ask.mock.calls.map((c) => [strict(c[0]), asked(c[0])])).toEqual([[false, '["1","2"]'], [false, '["2"]'], [true, '["1","2"]']]);
    expect(s.saved.results.map((r) => r.state)).toEqual(["right", "right"]);
  });
  it("replaces a comment that gives the fix away, that names a theorem by number, or that couldn't be checked", async () => {
    const both = { first: { "1": "problem" } as const, second: { "1": "problem" } as const };
    for (const o of [{ gives: () => true }, { guardFails: true }, { comment: "לפי משפט 3.18 זה לא נכון" }]) {
      const s = setup({ ...both, ...o });
      await s.run();
      expect(s.saved.comments[0]).toMatchObject({ comment: PLAIN.gap, line: "x = 1", page: 1 });
    }
    const fine = setup(both);
    await fine.run();
    expect(fine.saved.comments[0].comment).toBe("על מה זה נשען?");
  });
  it("splits a long assignment into at most 7 calls a look, and keeps every part", async () => {
    const parts = Array.from({ length: 19 }, (_, i) => String(i + 1));
    expect(batches(parts).map((b) => b.length)).toEqual([3, 3, 3, 3, 3, 3, 1]);
    expect(batches(Array.from({ length: 60 }, (_, i) => String(i))).length).toBe(7);
    const s = setup({ first: Object.fromEntries(parts.map((p) => [p, "right" as const])), second: Object.fromEntries(parts.map((p) => [p, "right" as const])) });
    await s.run();
    expect(s.saved.results).toHaveLength(19);
    expect(s.ask).toHaveBeenCalledTimes(14);
  });
  it("keeps what was paid for when a call fails, and the next run asks only for the rest", async () => {
    const first = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [String(i + 1), "right" as const]));
    const s = setup({ first, second: first, fail: (_a, nth) => (nth === 2 ? Object.assign(new Error("x"), { status: 529 }) : undefined) });
    await expect(s.run()).rejects.toMatchObject({ status: 529 });
    expect(s.saved.done).toBe(0);
    const draft = s.saved.drafts.at(-1)!;
    // the second call was the one that failed: 3 parts of the first look
    expect(draft.first).toHaveLength(10);
    expect(draft.second).toHaveLength(13);
    const t = setup({ first, second: first, draft });
    await t.run();
    expect(t.ask).toHaveBeenCalledTimes(1);
    expect(t.saved.results).toHaveLength(13);
  });
  it("a useless second look leaves the part as worth a look", async () => {
    const s = setup({ first: { "1": "problem" }, fail: (_a, nth) => (nth === 2 ? new BadAnswer("cut", usage) : undefined) });
    await s.run();
    expect(s.saved.results[0].state).toBe("look");
  });
  it("a group that came back empty is asked about again, not thrown away with the rest", async () => {
    const first = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [String(i + 1), "right" as const]));
    const s = setup({ parts: [...Object.keys(first), "7"], first, second: { ...first, "7": "right" } });
    await s.run();
    expect(s.saved.results.every((r) => r.state === "right")).toBe(true);
    expect(s.saved.results).toHaveLength(7);
  });
  it("when the comments can't be read over now, everything waits and nothing is paid for twice", async () => {
    const s = setup({ first: { "1": "problem" }, second: { "1": "problem" }, fail: (a) => (a.pdfUrls ? undefined : Object.assign(new Error("x"), { status: 402 })) });
    await expect(s.run()).rejects.toMatchObject({ status: 402 });
    const t = setup({ first: { "1": "problem" }, draft: s.saved.drafts.at(-1) });
    await t.run();
    expect(t.ask).toHaveBeenCalledTimes(1);
    expect(t.saved.results[0].state).toBe("problem");
  });
  it("a Word solution goes in as text after the sheet, and paragraph numbers aren't shown as pages", async () => {
    const blocks = [{ text: "[1] שאלה 1" }];
    const s = setup({ first: { "1": "problem" }, second: { "1": "problem" }, job: { solution: { word: { blocks, unread: 0 } } } });
    await s.run();
    expect(s.ask.mock.calls[0][0]).toMatchObject({ pdfUrls: ["https://x.test/sheet.pdf"], parts: blocks });
    expect(s.saved.comments[0]).toMatchObject({ page: null, line: "x = 1", sure: true });
  });
  it("no sheet, an expired link or an unreadable file says so; nothing to check costs nothing", async () => {
    await expect(setup({ first: { "1": "right" }, job: { sheetUrl: null } }).run()).rejects.toBeInstanceOf(Unreadable);
    await expect(setup({ first: { "1": "right" }, job: { solution: null } }).run()).rejects.toBeInstanceOf(Unreadable);
    await expect(setup({ parts: ["1"], first: {} }).run()).rejects.toBeInstanceOf(Unreadable);
    const s = setup({ job: null });
    await s.run();
    expect(s.ask).not.toHaveBeenCalled();
  });
  it("a solution replaced during the check goes back to the list", async () => {
    const e = await setup({ first: { "1": "right" }, replaced: true }).run().catch((x) => x);
    expect(e).toBeInstanceOf(Error);
    expect(e).not.toBeInstanceOf(Unreadable);
  });
});
