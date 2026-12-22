import { describe, expect, it, vi } from "vitest";
import { cleanHints, makeHintsHandler, neutralParts, type HintStore } from "@/lib/ai/hints";
import { missingParts } from "@/lib/studyTools";
import { BadAnswer } from "@/lib/ai/client";
import { Unreadable } from "@/lib/ai/run";

const L = ["מה ידוע על המכנה?", "נסו אינדוקציה.", "כמה גדול הביטוי יכול להיות?"];
const usage = { input: 1, output: 1, cacheWrite: 0, cacheRead: 0 };

describe("cleanHints", () => {
  const one = (o: object, parts = ["1", "2א"]) => cleanHints({ parts: [{ part: "2א", topic: "גבולות", levels: L, ...o }] }, parts);
  it("keeps a good part as it is", () => {
    expect(one({})).toEqual([{ part: "2א", topic: "גבולות", levels: L, decides: true }]);
    // only an explicit "no" skips the give-away check
    expect(one({ decides: false })[0].decides).toBe(false);
    expect(one({ decides: "no" })[0].decides).toBe(true);
  });
  it("drops parts that aren't on the sheet; with no list, accepts anything shaped like a part", () => {
    expect(one({ part: "9ט" })).toEqual([]);
    expect(one({ part: "3ב(1)" }, [])).toHaveLength(1);
    expect(one({ part: "bonus" }, [])).toEqual([]);
  });
  it("needs 2 or 3 levels of sane length", () => {
    expect(one({ levels: L.slice(0, 1) })).toEqual([]);
    expect(one({ levels: [...L, "רמז רביעי"] })[0].levels).toHaveLength(3);
    expect(one({ levels: [L[0], "א".repeat(401)] })).toEqual([]);
  });
  it("drops a hint that names a statement by number, but not one with an ordinary number", () => {
    expect(one({ levels: [L[0], "השתמשו במשפט 3.18"] })).toEqual([]);
    expect(one({ levels: [L[0], "לפי 2.33 בספר, טענה על גבולות"] })).toEqual([]);
    expect(one({ levels: [L[0], "מה קורה כשמציבים x = 0.5?"] })).toHaveLength(1);
  });
  it("first of two copies wins; a long topic is cut", () => {
    const r = cleanHints({ parts: [{ part: "1", topic: "א".repeat(300), levels: L }, { part: "1", topic: "שני", levels: L }] }, ["1"]);
    expect(r).toHaveLength(1);
    expect(r[0].topic).toHaveLength(200);
  });
  it.each([null, [], "x", { parts: "x" }, { parts: [null, 3, { part: 1 }] }])("garbage gives nothing: %o", (raw) => {
    expect(cleanHints(raw, [])).toEqual([]);
  });
});

describe("the hints handler", () => {
  const subject = { course: "20474", semester: "2027א", n: "02" };
  const setup = (answers: unknown[], over: Partial<Awaited<ReturnType<HintStore["request"]>>> = {}, exists = false) => {
    const saved: string[] = [];
    const store: HintStore = {
      exist: async () => exists,
      request: async () => ({ parts: ["1", "2א"], sheetUrl: "https://x.test/s.pdf", ...over }),
      save: async (_u, _s, rows) => void saved.push(...rows.map((r) => r.part)),
    };
    const ask = vi.fn(async (_a: { text: string; pdfUrl?: string }) => {
      const data = answers.shift();
      if (data instanceof Error) throw data;
      return { data, usage };
    });
    return { saved, ask, run: () => makeHintsHandler(store)({ userId: "u", subject, ask }) };
  };
  const P = (part: string) => ({ part, topic: null, levels: L, decides: false });
  const D = (part: string) => ({ ...P(part), decides: true });
  const verdicts = (o: Record<string, string>) => ({ parts: Object.entries(o).map(([part, lean]) => ({ part, lean })) });

  it("reads the sheet and saves every part", async () => {
    const s = setup([{ parts: [P("1"), P("2א")] }]);
    expect(await s.run()).toMatchObject({ url: "/courses/20474/assignment/02?tool=hints" });
    expect(s.saved).toEqual(["1", "2א"]);
    expect(s.ask).toHaveBeenCalledTimes(1);
    expect(s.ask.mock.calls[0][0].pdfUrl).toBe("https://x.test/s.pdf");
  });
  it("asks once more, only for the parts that are missing", async () => {
    const s = setup([{ parts: [P("1")] }, { parts: [P("2א")] }]);
    await s.run();
    expect(s.saved).toEqual(["1", "2א"]);
    expect(s.ask.mock.calls[1][0].text).toContain("2א");
    expect(s.ask.mock.calls[1][0].text).not.toContain('"1"');
  });
  it("saves what it has when the second round doesn't help", async () => {
    const s = setup([{ parts: [P("1")] }, {}]);
    await s.run();
    expect(s.saved).toEqual(["1"]);
    expect(s.ask).toHaveBeenCalledTimes(2);
  });
  it("keeps the first round when the second one breaks: it is already paid for", async () => {
    for (const e of [new BadAnswer("cut", usage), Object.assign(new Error("x"), { status: 402 })]) {
      const s = setup([{ parts: [P("1")] }, e]);
      await s.run();
      expect(s.saved).toEqual(["1"]);
      expect(s.ask).toHaveBeenCalledTimes(2);
    }
  });
  it("tries once more after a cut-off answer, and never makes more than 2 calls", async () => {
    const s = setup([new BadAnswer("cut", usage), { parts: [P("1")] }]);
    await s.run();
    expect(s.saved).toEqual(["1"]);
    expect(s.ask).toHaveBeenCalledTimes(2);
    const bad = setup([new BadAnswer("cut", usage), new BadAnswer("cut", usage), { parts: [P("1")] }]);
    await expect(bad.run()).rejects.toBeInstanceOf(BadAnswer);
    expect(bad.ask).toHaveBeenCalledTimes(2);
  });
  it("nothing usable, or no sheet, is Unreadable", async () => {
    await expect(setup([{}, {}]).run()).rejects.toThrow("לא הצלחתי לקרוא את הסעיפים בדף המטלה");
    const s = setup([], { sheetUrl: null });
    await expect(s.run()).rejects.toBeInstanceOf(Unreadable);
    expect(s.ask).not.toHaveBeenCalled();
  });
  it("doesn't pay for hints the overnight task already wrote", async () => {
    const s = setup([], {}, true);
    await s.run();
    expect(s.ask).not.toHaveBeenCalled();
  });

  it("a part that asks for a decision is saved only when its hints don't lean either way", async () => {
    const s = setup([{ parts: [P("1"), D("2א")] }, verdicts({ "2א": "no" }), { parts: [D("2א")] }, verdicts({ "2א": "neutral" })]);
    await s.run();
    expect(s.saved.sort()).toEqual(["1", "2א"]);
    expect(s.ask).toHaveBeenCalledTimes(4);
    // the check reads the hints alone, without the sheet
    expect(s.ask.mock.calls[1][0].pdfUrl).toBeUndefined();
    expect(s.ask.mock.calls[1][0].text).toContain("2א");
    expect(s.ask.mock.calls[1][0].text).not.toContain('"1"');
    // the rewrite is told what was wrong
    expect(s.ask.mock.calls[2][0].text).toMatch(/gave away/);
  });
  it("drops a part that still gives the answer away after the rewrite", async () => {
    const s = setup([{ parts: [P("1"), D("2א")] }, verdicts({ "2א": "yes" }), { parts: [D("2א")] }, verdicts({ "2א": "yes" })]);
    await s.run();
    expect(s.saved).toEqual(["1"]);
    expect(s.ask).toHaveBeenCalledTimes(4);
  });
  it("doesn't save what couldn't be checked", async () => {
    const s = setup([{ parts: [P("1"), D("2א")] }, new Error("busy"), { parts: [D("2א")] }, new Error("busy")]);
    await s.run();
    expect(s.saved).toEqual(["1"]);
  });
});

describe("neutralParts and missingParts", () => {
  it("only an explicit neutral passes", () => {
    const raw = { parts: [{ part: "1", lean: "neutral" }, { part: "2א", lean: "yes" }, { part: "3" }] };
    expect(neutralParts(raw)).toEqual(new Set(["1"]));
    expect(neutralParts(null)).toEqual(new Set());
  });
  it("lists the parts of the sheet that got no hints", () => {
    expect(missingParts(["1", "2א", "2ב"], ["2א"])).toEqual(["1", "2ב"]);
    expect(missingParts([], ["2א"])).toEqual([]);
  });
});
