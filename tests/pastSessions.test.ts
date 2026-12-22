import { describe, expect, it } from "vitest";
import { pastSessionsFor, planFor } from "@/lib/planfor";
import { cutId, cutOf, sessionKey, type Session, type SessionMove } from "@/lib/planner";
import { addDays } from "@/lib/semester";
import { courses, events, prefs, routines } from "./fixtures/owner";

type Row = { session_key: string; status: string; minutes: number | null; updated_at?: string };
const input = (today: string, rows: Row[] = [], moves: Record<string, SessionMove> = {}) => ({ today, prefs: { ...prefs, moves }, progress: {}, exams: [], events, rows, courses, routines });
const plan = (...a: Parameters<typeof input>) => planFor(input(...a));
const past = (...a: Parameters<typeof input>) => pastSessionsFor(input(...a), plan(...a));
const on = (list: Session[], d: string) => list.filter((s) => s.date === d);
const brief = (list: Session[]) => list.map((s) => `${s.start}-${s.end} ${sessionKey(s)}`);
const cut = (s: Session): Record<string, SessionMove> => ({ [cutId(cutOf(s))]: { ...cutOf(s), deleted: true } });
const D = "2026-11-10"; // Tuesday

describe("past sessions", () => {
  it("yesterday shows exactly what was planned yesterday", () => {
    expect(on(plan(D).sessions, D).length).toBeGreaterThan(1);
    expect(brief(on(past(addDays(D, 1)), D))).toEqual(brief(on(plan(D).sessions, D)));
  });

  it("marking late changes no past day", () => {
    const today = addDays(D, 1);
    const before = past(today);
    const rows = on(before, D).map((s) => ({ session_key: sessionKey(s), status: "done", minutes: s.minutes, updated_at: `${today}T09:00:00Z` }));
    expect(brief(past(today, rows))).toEqual(brief(before));
  });

  it("reaches two weeks back, never today, without repeats", () => {
    const list = past("2026-11-20");
    expect(list.every((s) => s.date >= "2026-11-06" && s.date < "2026-11-20")).toBe(true);
    expect(new Set(list.map(sessionKey)).size).toBe(list.length);
  });

  it("a past session can be deleted", () => {
    const [a, ...rest] = on(past(addDays(D, 1)), D);
    expect(brief(on(past(addDays(D, 1), [], cut(a)), D))).toEqual(brief(rest));
  });

  it("an assignment submitted later was still open then", () => {
    const base = input(addDays(D, 1));
    const now = { ...base, progress: Object.fromEntries(courses.flatMap((c) => c.assignments.map((a) => [`${c.code}-${a.n}`, { status: "submitted" as const, grade: null, updated: `${addDays(D, 1)}T09:00:00Z` }]))) };
    expect(brief(on(pastSessionsFor(now, planFor(now)), D))).toEqual(brief(on(plan(D).sessions, D)));
  });
});

describe("deleting a planned session", () => {
  it("leaves the hour free and the rest of the day alone", () => {
    for (const s of on(plan(D).sessions, D)) {
      const rest = on(plan(D).sessions, D).filter((x) => sessionKey(x) !== sessionKey(s));
      expect(brief(on(plan(D, [], cut(s)).sessions, D))).toEqual(brief(rest));
    }
  });

  it("stays deleted as the day gets closer, whichever course the plan puts there", () => {
    const target = addDays(D, 2);
    const s = on(plan("2026-11-08").sessions, target)[0];
    for (let today = "2026-11-08"; today <= target; today = addDays(today, 1))
      expect(on(plan(today, [], cut(s)).sessions, target).some((x) => x.start === s.start), today).toBe(false);
  });

  it("works for a session that was moved by hand, and undo brings the move back", () => {
    const s = on(plan(D).sessions, D)[0];
    const move = { [sessionKey(s)]: { date: addDays(D, 1), start: "18:00", minutes: 60 } };
    const moved = plan(D, [], move).sessions.find((x) => x.moved)!;
    expect(moved.start).toBe("18:00");
    const after = plan(D, [], { ...move, ...cut(moved) }).sessions;
    expect(after.some((x) => sessionKey(x) === sessionKey(s))).toBe(false);
  });
});
