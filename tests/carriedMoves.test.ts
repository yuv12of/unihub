import { describe, expect, it } from "vitest";
import { pastSessionsFor, planFor } from "@/lib/planfor";
import { cutId, cutOf, sessionKey, type SessionMove } from "@/lib/planner";
import { addDays } from "@/lib/semester";
import { courses, events, prefs, routines } from "./fixtures/owner";

type Row = { session_key: string; status: string; minutes: number | null; updated_at?: string };
const input = (today: string, moves: Record<string, SessionMove>, rows: Row[] = [], progress = {}) => ({ today, prefs: { ...prefs, moves }, progress, exams: [], events, rows, courses, routines });
const plan = (...a: Parameters<typeof input>) => planFor(input(...a)).sessions;
const D = "2026-11-10"; // Tuesday
const to = addDays(D, 2);
const all = plan(D, {}).filter((s) => s.date === D);

describe("a session moved to a later day", () => {
  it.each(all.map((s) => [sessionKey(s), s] as const))("%s stays there after its planned day passed", (key, s) => {
    const moves = { [key]: { date: to, start: "18:00", minutes: 60 } };
    for (const today of [D, addDays(D, 1), to]) {
      const got = plan(today, moves).filter((x) => sessionKey(x) === key);
      expect(got.map((x) => [x.date, x.start, x.end, x.title, x.moveKey]), today).toEqual([[to, "18:00", "19:00", s.title, key]]);
    }
    // the day after: once, on the day it was moved to
    const later = input(addDays(to, 1), moves);
    const past = pastSessionsFor(later, planFor(later)).filter((x) => sessionKey(x) === key);
    expect(past.map((x) => x.date)).toEqual([to]);
  });

  it("keeps a course change", () => {
    const s = all.find((x) => x.kind === "routine") ?? all[0];
    const other = courses.find((c) => c.code !== s.courseCode)!.code;
    const moves = { [sessionKey(s)]: { date: to, start: "18:00", minutes: 60, code: other } };
    const find = (today: string) => plan(today, moves).filter((x) => x.moved).map((x) => [sessionKey(x), x.courseCode, x.title]);
    expect(find(to)).toEqual(find(D));
  });

  it("counts as planned work, so the assignment isn't planned twice", () => {
    const s = plan(D, {}).find((x) => x.kind === "assignment")!;
    const today = addDays(s.date, 1);
    const total = (moves: Record<string, SessionMove>) => {
      const p = planFor(input(today, moves));
      const of = p.sessions.filter((x) => x.kind === "assignment" && x.courseCode === s.courseCode && x.ref!.startsWith(s.ref!));
      return of.reduce((n, x) => n + x.minutes, 0) + p.warnings.filter((w) => s.title.includes(w.title)).reduce((n, w) => n + w.missingMinutes, 0);
    };
    expect(total({ [sessionKey(s)]: { date: today, start: "18:00", minutes: 60 } })).toBe(total({}));
  });

  it("goes away when it's deleted or its assignment was handed in", () => {
    const s = plan(D, {}).find((x) => x.kind === "assignment")!;
    const key = sessionKey(s);
    const today = addDays(s.date, 1);
    const moves = { [key]: { date: today, start: "18:00", minutes: 60 } };
    const moved = plan(today, moves).find((x) => sessionKey(x) === key)!;
    const has = (list: ReturnType<typeof plan>) => list.some((x) => sessionKey(x) === key);
    expect(has(plan(today, { ...moves, [cutId(cutOf(moved))]: { ...cutOf(moved), deleted: true } }))).toBe(false);
    const n = s.ref!.slice(1).replace(/-\d+$/, "");
    const progress = { [`${s.courseCode}-${n}`]: { status: "submitted", grade: null } };
    expect(has(plan(today, moves, [], progress))).toBe(false);
    // but one already marked done stays visible
    expect(has(plan(today, moves, [{ session_key: key, status: "done", minutes: 60 }], progress))).toBe(true);
  });
});
