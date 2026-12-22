import { buildPlan, PAST_DAYS, sessionKey, type Busy, type Exam, type Plan, type Session, type StudyPrefs } from "@/lib/planner";
import { coursesFor, progressKey, type ProgressMap } from "@/lib/progress";
import { addDays, todayInIsrael, type Course } from "@/lib/semester";
import { shiftBusy, shiftOccurrences, sleepInShifts } from "@/lib/sleepIn";
import { expandRoutines, routineBusy, type Occurrence, type Routine, type RoutineLog } from "@/lib/routines";

interface EventLike {
  date: string;
  start_time: string | null;
  end_time: string | null;
  kind: string;
  cancelled?: boolean;
  title?: string;
  source?: string;
}

export function busyFromEvents(events: EventLike[]): Busy[] {
  // Optional things (phone tutoring hours, registration dates) and cancelled meetings don't block study time.
  return events
    .filter((e) => e.start_time && e.end_time && e.kind !== "other" && !e.cancelled)
    .map((e) => ({ date: e.date, start: e.start_time!, end: e.end_time! }));
}

/** The plan, shared by the app and the server routes so both always agree. */
export function planFor({
  today,
  prefs,
  progress,
  exams,
  events,
  rows,
  courses,
  routines = [],
  offDays = [],
  extraBusy = [],
  until,
}: {
  /** last day needed (default: to the last deadline) */
  until?: string;
  offDays?: string[];
  /** extra blocked time (e.g. Friday evening in Shabbat rest mode) */
  extraBusy?: Busy[];
  /** Life routines: timed fixed ones that block study are planned around. */
  routines?: Routine[];
  /** The user's courses (without deadline extensions; they're applied here). */
  courses: Course[];
  today: string;
  prefs: StudyPrefs;
  progress: ProgressMap;
  exams: Exam[];
  events: EventLike[];
  rows: { session_key: string; status: string; minutes: number | null }[];
}): Plan {
  return buildPlan({
    today,
    prefs,
    progress,
    exams,
    // A sleep-in pushes the morning routines it covers to right after it.
    busy: [...extraBusy, ...busyFromEvents(events), ...shiftBusy(routineBusy(routines, today, until ?? addDays(today, 240)), sleepInShifts(events))],
    courses: coursesFor(progress, courses),
    doneMinutes: Object.fromEntries(rows.filter((r) => r.status === "done" && r.minutes).map((r) => [r.session_key, r.minutes!])),
    skipped: new Set(rows.filter((r) => r.status === "skipped").map((r) => r.session_key)),
    offDays,
    until,
  });
}

/**
 * The sessions that were planned on past days, so they can still be marked or deleted. The plan always
 * starts today, so each past day is planned again as of that day: only marks and submissions made by
 * then count. Marking yesterday's session today therefore doesn't reshuffle yesterday.
 */
export function pastSessionsFor(
  input: Omit<Parameters<typeof planFor>[0], "rows"> & { rows: { session_key: string; status: string; minutes: number | null; updated_at?: string }[] },
  plan: Plan,
  from = addDays(input.today, -PAST_DAYS),
): Session[] {
  const { today, rows, progress, courses } = input;
  const day = (iso?: string) => (iso ? todayInIsrael(new Date(iso)) : "");
  const rowDay = rows.map((r) => day(r.updated_at));
  // the day each assignment was closed; a grade also touches the row, long after it was submitted
  const closed = new Map<string, string>();
  for (const c of coursesFor(progress, courses))
    for (const a of c.assignments) {
      const p = progress[progressKey(c.code, a.n)];
      if (p?.status !== "submitted" && p?.status !== "skipped") continue;
      const on = day(p.updated);
      closed.set(progressKey(c.code, a.n), p.grade != null && a.due < on ? a.due : on);
    }

  const seen = new Set(plan.sessions.map(sessionKey));
  const out: Session[] = [];
  const first = addDays(today, -PAST_DAYS);
  for (let d = from > first ? from : first; d < today; d = addDays(d, 1)) {
    const then = planFor({
      ...input,
      today: d,
      until: addDays(d, 14), // a session can be moved here from up to 13 days later
      rows: rows.filter((_, i) => rowDay[i] <= d),
      progress: Object.fromEntries(Object.entries(progress).map(([k, p]) => [k, (closed.get(k) ?? "") > d ? { ...p, status: "todo" as const } : p])),
    });
    for (const s of then.sessions) {
      if (s.date >= today || (s.date !== d && s.keyDate !== d)) continue;
      const key = sessionKey(s);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(s);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

/** Routine occurrences for a date range, placed around events and the study plan. */
export function occurrencesFor({
  routines,
  logs,
  events,
  plan,
  today,
  from,
  to,
  offDays = [],
}: {
  offDays?: string[];
  routines: Routine[];
  logs: RoutineLog[];
  events: EventLike[];
  plan: Plan;
  today: string;
  from: string;
  to: string;
}): Occurrence[] {
  const taken = [
    // Optional slots (kind "other", e.g. phone tutoring hours) stay free for routines too.
    ...events.filter((e) => e.start_time && e.end_time && e.kind !== "other" && !e.cancelled).map((e) => ({ date: e.date, start: e.start_time!, end: e.end_time! })),
    ...plan.sessions.map((s) => ({ date: s.date, start: s.start, end: s.end })),
  ];
  return shiftOccurrences(expandRoutines({ routines, logs, from, to, today, taken, offDays }), sleepInShifts(events)).sort(
    (a, b) => a.date.localeCompare(b.date) || (a.start ?? "99").localeCompare(b.start ?? "99"),
  );
}
