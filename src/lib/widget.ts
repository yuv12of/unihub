import type { buildFromFeed } from "@/lib/privateFeed";
import { nextExams, sessionKey } from "@/lib/planner";
import { occurrencesFor } from "@/lib/planfor";
import { DAY_LETTERS, emojiOf, weekStart } from "@/lib/routines";
import { addDays, allDeadlines, daysBetween, formatHebrewDate, relativeDays, themeOf, typeLabel } from "@/lib/semester";
import { progressKey } from "@/lib/progress";
import { fromIsraelLocal, range } from "@/lib/time";

export interface WidgetItem { kind: "study" | "meetup" | "event" | "routine"; title: string; sub: string | null; time: string; startMs: number; endMs: number; color: string; done: boolean; url: string }
export interface WidgetDeadline { label: string; course: string; color: string; daysLeft: number; when: string; weight: number; urgent: boolean; url: string }
export interface WidgetExam { course: string; color: string; moed: string; daysLeft: number; when: string; url: string }
export interface WidgetPayload {
  v: 1; at: string; date: string; dateLabel: string;
  state: "normal" | "rest" | "off"; stateLabel: string | null;
  items: WidgetItem[]; deadlines: WidgetDeadline[]; exams: WidgetExam[];
  week: { goal: number | null; done: number; planned: number; days: { letter: string; minutes: number; today: boolean }[]; streak: number };
  counts: { cards: number; updates: number };
  reading: { course: string; color: string; label: string; url: string }[];
  links: { app: string; focus: string; log: string; add: string; study: string; calendar: string };
}
export interface WidgetExtras { origin: string; restDays: string[]; roughDays: string[]; cardsDue: number; readings: { course_code: string; ref: string; starts: string | null; label: string }[] }

const INK_SOFT = "#535e75";
const DEADLINE_WINDOW_DAYS = 21;
const MAX_DEADLINES = 6;
const MAX_EXAMS = 2;
const KIND_ORDER: Record<WidgetItem["kind"], number> = { study: 0, meetup: 1, event: 2, routine: 3 };

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** The moment of a clock time on a date; "24:00" is midnight at the start of the next day. */
function msOf(date: string, hhmm: string): number {
  if (toMinutes(hhmm) >= 24 * 60) return fromIsraelLocal(`${addDays(date, 1)}T00:00`)!;
  return fromIsraelLocal(`${date}T${hhmm}`)!;
}

/** Start and end moments of a slot; an end that is not after its start (a routine ending "00:00") is past midnight. */
function spanOf(date: string, start: string, end: string | null): { startMs: number; endMs: number } {
  const startMs = msOf(date, start);
  if (!end) return { startMs, endMs: startMs };
  let endMs = msOf(date, end);
  if (endMs <= startMs) endMs = msOf(addDays(date, 1), end);
  return { startMs, endMs };
}

/**
 * Days in a row with study, counted back from today (or from yesterday while today has none yet).
 * Rest and rough days neither count nor break the run; any other gap ends it.
 */
export function currentStreak(studyDays: Set<string>, today: string, offDays: string[]): number {
  if (studyDays.size === 0) return 0;
  const off = new Set(offDays);
  const earliest = [...studyDays].sort()[0];
  let n = 0;
  for (let d = today; d >= earliest; d = addDays(d, -1)) {
    if (studyDays.has(d)) n++;
    else if (off.has(d)) continue;
    else if (d !== today) break;
  }
  return n;
}

export function widgetPayload(built: ReturnType<typeof buildFromFeed>, now: { date: string; minutes: number; ms: number }, extras: WidgetExtras): WidgetPayload {
  const { feed, progress, exams, plan, sessions, courses, routines, logs, offDays } = built;
  const { date } = now;
  const status = feed.session_status ?? {};
  const url = (path: string) => extras.origin + path;
  const state: WidgetPayload["state"] = extras.restDays.includes(date) ? "rest" : extras.roughDays.includes(date) ? "off" : "normal";

  const items: WidgetItem[] = [];
  if (state === "normal") {
    for (const s of sessions.filter((x) => x.date === date)) {
      items.push({
        kind: "study", title: s.title, sub: s.why ?? null, time: range(s.start, s.end),
        ...spanOf(date, s.start, s.end), color: themeOf(courses, s.courseCode).hex,
        done: status[sessionKey(s)] === "done", url: url("/?focus=1"),
      });
    }
    for (const e of feed.events.filter((x) => x.date === date && (x.kind !== "other" || x.source === "opal" || x.source === "google"))) {
      if (e.cancelled || !e.start_time) continue;
      const meetup = e.kind === "tutorial" && !!e.course_code;
      items.push({
        kind: meetup ? "meetup" : "event", title: e.title, sub: e.location, time: range(e.start_time, e.end_time),
        ...spanOf(date, e.start_time, e.end_time),
        color: e.course_code ? themeOf(courses, e.course_code).hex : INK_SOFT, done: false,
        url: meetup ? url(`/meetup/${e.course_code}/${date}`) : url("/semester"),
      });
    }
    const occ = occurrencesFor({ routines, logs, events: feed.events, plan, today: date, from: date, to: date, offDays });
    for (const o of occ) {
      if (!o.start || !o.end || o.category === "sleep" || o.category === "meal") continue;
      items.push({
        kind: "routine", title: `${emojiOf({ emoji: o.emoji, category: o.category })} ${o.title}`, sub: null, time: range(o.start, o.end),
        ...spanOf(date, o.start, o.end), color: INK_SOFT, done: o.done, url: url("/routines"),
      });
    }
    items.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  }

  const deadlines: WidgetDeadline[] = allDeadlines(date, courses)
    .filter((d) => {
      const st = progress[progressKey(d.course.code, d.n)]?.status;
      return d.daysLeft >= 0 && d.daysLeft <= DEADLINE_WINDOW_DAYS && st !== "submitted" && st !== "skipped";
    })
    .slice(0, MAX_DEADLINES)
    .map((d) => ({
      label: `${typeLabel[d.type]} ${d.n}`, course: themeOf(courses, d.course.code).short, color: themeOf(courses, d.course.code).hex,
      daysLeft: d.daysLeft, when: relativeDays(d.daysLeft), weight: d.weight, urgent: d.daysLeft <= 2,
      url: url(`/courses/${d.course.code}/assignment/${d.n}`),
    }));

  const examList: WidgetExam[] = nextExams(exams, date).slice(0, MAX_EXAMS).map((e) => {
    const daysLeft = daysBetween(date, e.date);
    return { course: themeOf(courses, e.course_code).short, color: themeOf(courses, e.course_code).hex, moed: e.moed, daysLeft, when: relativeDays(daysLeft), url: url(`/courses/${e.course_code}`) };
  });

  // Done study minutes per date, counted like triggerContext does.
  const doneByDate: Record<string, number> = {};
  for (const [k, st] of Object.entries(status)) {
    if (st === "done") doneByDate[k.slice(0, 10)] = (doneByDate[k.slice(0, 10)] ?? 0) + Math.max(1, feed.session_minutes?.[k] ?? 0);
  }
  const ws = weekStart(date);
  const we = addDays(ws, 6);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(ws, i);
    return { letter: DAY_LETTERS[i], minutes: doneByDate[d] ?? 0, today: d === date };
  });
  const weekDone = Object.entries(doneByDate).filter(([d]) => d >= ws && d <= date).reduce((n, [, m]) => n + m, 0);
  const planned = plan.sessions
    .filter((s) => s.date >= date && s.date <= we && !status[sessionKey(s)] && (s.date > date || toMinutes(s.end) > now.minutes))
    .reduce((n, s) => n + s.minutes, 0);

  // Each course's latest reading row that has started (no start date counts as started).
  const reading: WidgetPayload["reading"] = [];
  for (const c of courses) {
    const rows = extras.readings.filter((r) => r.course_code === c.code && (!r.starts || r.starts <= date));
    if (!rows.length) continue;
    const latest = rows.reduce((a, b) => ((b.starts ?? "") >= (a.starts ?? "") ? b : a));
    reading.push({ course: themeOf(courses, c.code).short, color: themeOf(courses, c.code).hex, label: latest.label, url: url(`/courses/${c.code}`) });
  }

  return {
    v: 1,
    at: new Date(now.ms).toISOString(),
    date,
    dateLabel: formatHebrewDate(date, { weekday: "long", day: "numeric", month: "long" }),
    state,
    stateLabel: state === "rest" ? "יום מנוחה" : state === "off" ? "יום קל, בלי תוכנית" : null,
    items,
    deadlines,
    exams: examList,
    week: { goal: feed.prefs?.weekly_goal_minutes ?? null, done: weekDone, planned, days, streak: currentStreak(new Set(Object.keys(doneByDate)), date, offDays) },
    counts: { cards: extras.cardsDue, updates: feed.updates_pending ?? 0 },
    reading,
    links: { app: url("/"), focus: url("/?focus=1"), log: url("/?log=1"), add: url("/?add=1"), study: url("/study"), calendar: url("/semester") },
  };
}
