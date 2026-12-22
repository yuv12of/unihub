import { describe, expect, it } from "vitest";
import { atStake, cleanLooks, compareRounds, estimate, joinLooks, readResults, weights, type Look, type PartResult, type Problem } from "@/lib/solutionCheck";

const P = (o: Partial<Problem> = {}): Problem => ({ page: 2, line: "x", kind: "gap", lost: 40, comment: "למה?", ...o });
const L = (part: string, verdict: Look["verdict"], problems: Problem[] = []): Look => ({ part, verdict, printed: null, problems });
const R = (part: string, state: PartResult["state"], low = 0, high = low, printed: number | null = null): PartResult => ({ part, state, low, high, printed });

describe("cleanLooks", () => {
  const one = (o: object) => cleanLooks({ parts: [{ part: "1", verdict: "problem", points: 0, problems: [{ page: 1, line: "a", kind: "slip", lost: 20, comment: "c" }], ...o }] }, ["1"]);
  it("keeps what is well formed, and turns 'not printed' into null", () => {
    expect(one({})).toEqual([{ part: "1", verdict: "problem", printed: null, problems: [{ page: 1, line: "a", kind: "slip", lost: 20, comment: "c" }] }]);
  });
  it("a problem without a usable comment is 'could not check', not a silent deduction", () => {
    expect(one({ problems: [] })[0].verdict).toBe("unclear");
    expect(one({ problems: [{ kind: "slip", lost: 20, comment: " " }] })[0].verdict).toBe("unclear");
  });
  it("bounds everything it takes", () => {
    const p = one({ problems: [{ page: 0, line: "", kind: "gap", lost: 900, comment: "א".repeat(700) }] })[0].problems[0];
    expect(p).toMatchObject({ page: null, line: null, lost: 100 });
    expect(p.comment).toHaveLength(600);
  });
  it("ignores parts nobody asked about, repeats and garbage", () => {
    expect(cleanLooks({ parts: [{ part: "9", verdict: "right" }, { part: "1", verdict: "right" }, { part: "1", verdict: "missing" }, null, { part: "1", verdict: "ok" }] }, ["1"])).toHaveLength(1);
    for (const raw of [null, [], "x", { parts: 3 }]) expect(cleanLooks(raw, [])).toEqual([]);
  });
});

describe("joinLooks", () => {
  const join = (a: Look | null, b?: Look) => joinLooks(["1"], a ? [a] : [], b ? [b] : []);
  it("a mistake both looks found counts, with the range between them", () => {
    const j = join(L("1", "problem", [P({ lost: 40 })]), L("1", "problem", [P({ lost: 25, page: 3 })]));
    expect(j.results).toEqual([R("1", "problem", 25, 40)]);
    expect(j.found[0].sure).toBe(true);
  });
  it("a mistake only one look found is worth a look and costs nothing at best", () => {
    for (const b of [L("1", "right"), L("1", "unclear"), undefined]) {
      const j = join(L("1", "problem", [P({ lost: 40 })]), b);
      expect(j.results).toEqual([R("1", "look", 0, 40)]);
      expect(j.found[0].sure).toBe(false);
    }
  });
  it("a mistake the first look missed is worth a look too, whichever look found it", () => {
    const j = join(L("1", "right"), L("1", "problem", [P({ lost: 30 })]));
    expect(j.results).toEqual([R("1", "look", 0, 30)]);
    expect(j.found).toEqual([{ ...P({ lost: 30 }), part: "1", sure: false }]);
  });
  it("two different mistakes in one part: both are shown, neither is certain", () => {
    const j = join(L("1", "problem", [P({ page: 1, lost: 40 })]), L("1", "problem", [P({ page: 9, lost: 10 })]));
    expect(j.results).toEqual([R("1", "look", 0, 40)]);
    expect(j.found.map((f) => [f.page, f.sure])).toEqual([[1, false], [9, false]]);
    const k = join(L("1", "problem", [P({ page: 1, lost: 40 })]), L("1", "problem", [P({ page: 1, lost: 30 }), P({ page: 9, lost: 10 })]));
    expect(k.results).toEqual([R("1", "problem", 40, 40)]);
    expect(k.found.map((f) => [f.page, f.sure])).toEqual([[1, true], [9, false]]);
  });
  it("an unanswered part needs both looks to agree", () => {
    expect(join(L("1", "missing"), L("1", "missing")).results).toEqual([R("1", "missing", 100, 100)]);
    expect(join(L("1", "missing"), L("1", "right")).results).toEqual([R("1", "look", 0, 100)]);
    expect(join(L("1", "missing")).results[0].state).toBe("look");
  });
  it("what nobody could read stays open; what only the second look read is taken from it", () => {
    expect(join(null).results).toEqual([R("1", "unclear", 0, 100)]);
    expect(join(null, L("1", "right")).results).toEqual([R("1", "right")]);
    expect(join(null, L("1", "problem", [P()])).results[0].state).toBe("look");
  });
});

describe("weights", () => {
  it("splits a question's points between its parts", () => {
    const { of, rough } = weights([R("1א", "right"), R("1ב", "right"), R("2", "right")], [{ part: "1א", points: 60 }, { part: "2", points: 40 }]);
    expect([...of.values()]).toEqual([30, 30, 40]);
    expect(rough).toBe(false);
  });
  it("uses the parts' own printed points when they add up", () => {
    const parts = [R("1א", "right", 0, 0, 10), R("1ב", "right", 0, 0, 30)];
    expect([...weights(parts, [{ part: "1א", points: 40 }]).of.values()]).toEqual([25, 75]);
    expect([...weights(parts, [{ part: "1א", points: 50 }]).of.values()]).toEqual([50, 50]);
    expect(weights(parts, []).rough).toBe(false);
  });
  it("no points anywhere: the same for every part, and says so", () => {
    const { of, rough } = weights([R("1", "right"), R("2", "right", 0, 0, 7)], []);
    expect([...of.values()]).toEqual([50, 50]);
    expect(rough).toBe(true);
  });
});

describe("estimate", () => {
  const sheet = [{ part: "1", points: 50 }, { part: "2", points: 50 }];
  it("widens with doubt and is never narrower than 6", () => {
    expect(estimate([R("1", "right"), R("2", "right")], sheet)).toEqual({ low: 94, high: 100, rough: false });
    expect(estimate([R("1", "right"), R("2", "problem", 20, 40)], sheet)).toEqual({ low: 80, high: 90, rough: false });
    expect(estimate([R("1", "right"), R("2", "look", 0, 40)], sheet)).toEqual({ low: 80, high: 100, rough: false });
    expect(estimate([R("1", "right"), R("2", "unclear", 0, 100)], sheet)).toEqual({ low: 50, high: 100, rough: false });
  });
  it("says nothing when most of it wasn't checked", () => {
    expect(estimate([R("1", "unclear", 0, 100), R("2", "unclear", 0, 100)], sheet)).toBeNull();
    expect(estimate([], sheet)).toBeNull();
  });
  it("stays between 0 and 100", () => {
    expect(estimate([R("1", "missing", 100), R("2", "missing", 100)], sheet)).toEqual({ low: 0, high: 6, rough: false });
  });
  it("points at stake", () => {
    expect(atStake(12.5, 40)).toBe(5);
    expect(atStake(undefined, null)).toBe(0);
  });
});

describe("rounds and stored results", () => {
  it("says what was fixed, what is still open and what is new", () => {
    expect(compareRounds([R("1", "problem", 20), R("2", "missing", 100), R("3", "right")], [R("1", "right"), R("2", "problem", 30), R("3", "problem", 10)])).toEqual({ fixed: ["1"], open: ["2"], fresh: ["3"] });
    expect(compareRounds([], [R("1", "right")])).toBeNull();
  });
  it("drops malformed rows and puts parts in order", () => {
    expect(readResults([{ part: "2", state: "right", low: 0, high: 0 }, { part: "1", state: "problem", low: 50, high: 10 }, { part: "x", state: "right" }, { part: "3", state: "great" }, null])).toEqual([R("1", "problem", 50, 50), R("2", "right")]);
    expect(readResults("x")).toEqual([]);
  });
});
