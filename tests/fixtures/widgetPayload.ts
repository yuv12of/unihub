import type { WidgetItem, WidgetPayload } from "@/lib/widget";

/** A hand-built widget payload around a moment: 5 items, 3 deadlines (one urgent), 1 exam, week 620/1200, streak 4, 12 cards. */
export const ORIGIN = "https://unihub.example";
export const KEY = "ab12cd34".repeat(6);
export const MIN = 60_000;
export const HOUR = 60 * MIN;
/** 17.12.2026 10:30 in Israel. */
export const NOW = Date.UTC(2026, 11, 17, 8, 30);

export const TITLES = ["☀️ שגרת בוקר", "אינפי 1 · פרק 3", "מפגש אלגברה", "רופא", "🏃 ריצה"] as const;
/** As lib/time's range() sends them: isolated left to right (U+2066…U+2069) so they read 08:00–09:00 in Hebrew text. */
const ltr = (s: string) => `\u2066${s}\u2069`;
export const TIMES = ["08:00–09:00", "10:00–11:30", "12:00–13:00", "14:00–14:30", "15:30–16:30"].map(ltr);

export function payload(now: number = NOW): WidgetPayload {
  const span = (from: number, to: number) => ({ startMs: now + from * MIN, endMs: now + to * MIN });
  const items: WidgetItem[] = [
    { kind: "routine", title: TITLES[0], sub: null, time: TIMES[0], ...span(-150, -90), color: "#535e75", done: true, url: `${ORIGIN}/routines` },
    { kind: "study", title: TITLES[1], sub: "ממ״ן 11 בעוד שבוע", time: TIMES[1], ...span(-30, 60), color: "#2f5bd3", done: false, url: `${ORIGIN}/?focus=1` },
    { kind: "meetup", title: TITLES[2], sub: "זום", time: TIMES[2], ...span(90, 150), color: "#12855a", done: false, url: `${ORIGIN}/meetup/20109/2026-12-17` },
    { kind: "event", title: TITLES[3], sub: "קליניקה", time: TIMES[3], ...span(210, 240), color: "#535e75", done: false, url: `${ORIGIN}/semester` },
    { kind: "routine", title: TITLES[4], sub: null, time: TIMES[4], ...span(300, 360), color: "#535e75", done: false, url: `${ORIGIN}/routines` },
  ];
  return {
    v: 1,
    at: new Date(now).toISOString(),
    date: "2026-12-17",
    dateLabel: "יום חמישי, 17 בדצמבר",
    state: "normal",
    stateLabel: null,
    items,
    deadlines: [
      { label: "ממ״ן 11", course: "אינפי", color: "#2f5bd3", daysLeft: 2, when: "בעוד יומיים", weight: 3, urgent: true, url: `${ORIGIN}/courses/20474/assignment/11` },
      { label: "ממ״ן 12", course: "אלגברה", color: "#12855a", daysLeft: 9, when: "בעוד 9 ימים", weight: 4, urgent: false, url: `${ORIGIN}/courses/20109/assignment/12` },
      { label: "ממ״ח 01", course: "אינפי", color: "#2f5bd3", daysLeft: 16, when: "בעוד 16 ימים", weight: 1, urgent: false, url: `${ORIGIN}/courses/20474/assignment/01` },
    ],
    exams: [{ course: "אינפי", color: "#2f5bd3", moed: "א", daysLeft: 40, when: "בעוד 40 ימים", url: `${ORIGIN}/courses/20474` }],
    week: {
      goal: 1200, done: 620, planned: 400, streak: 4,
      days: ["א", "ב", "ג", "ד", "ה", "ו", "ש"].map((letter, i) => ({ letter, minutes: [120, 150, 90, 170, 90, 0, 0][i], today: i === 4 })),
    },
    counts: { cards: 12, updates: 1 },
    reading: [{ course: "אינפי", color: "#2f5bd3", label: "שבוע 8: פרק 3", url: `${ORIGIN}/courses/20474` }],
    links: { app: `${ORIGIN}/`, focus: `${ORIGIN}/?focus=1`, log: `${ORIGIN}/?log=1`, add: `${ORIGIN}/?add=1`, study: `${ORIGIN}/study`, calendar: `${ORIGIN}/semester` },
  };
}

const DAY_LETTERS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

/** A normal day with nothing in it: no items, deadlines, exams or reading, no weekly goal, nothing counted. */
export function emptyPayload(now: number = NOW): WidgetPayload {
  return {
    ...payload(now),
    items: [],
    deadlines: [],
    exams: [],
    week: { goal: null, done: 0, planned: 0, streak: 0, days: DAY_LETTERS.map((letter, i) => ({ letter, minutes: 0, today: i === 4 })) },
    counts: { cards: 0, updates: 0 },
    reading: [],
  };
}

const LONG = "סיכום מורחב של ההרצאה על אלגוריתמים, מבני נתונים וסיבוכיות חישובית";
/** 15 titles of exactly 60 characters. */
export const LONG_TITLES = Array.from({ length: 15 }, (_, i) => `${i + 1}. ${LONG}`.slice(0, 60));

/**
 * A long day: 15 half-hour items from 4 hours ago (the first 8 done, the 9th on now), 60-character titles;
 * 6 deadlines (the first two urgent), 2 exams, 6 reading rows.
 */
export function longPayload(now: number = NOW): WidgetPayload {
  const colours = ["#2f5bd3", "#12855a", "#b5482a", "#535e75"];
  const items: WidgetItem[] = LONG_TITLES.map((title, i) => ({
    kind: "study", title, sub: null, time: ltr(`${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`),
    startMs: now + (i - 8) * 30 * MIN, endMs: now + (i - 7) * 30 * MIN, color: colours[i % 4], done: i < 8, url: `${ORIGIN}/item/${i}`,
  }));
  return {
    ...payload(now),
    items,
    deadlines: [1, 2, 5, 9, 14, 20].map((daysLeft, i) => ({
      label: `ממ״ן ${11 + i} בקורס מבוא למדעי המחשב`, course: "מבוא למדמ״ח", color: colours[i % 4], daysLeft, when: `בעוד ${daysLeft} ימים`,
      weight: 3, urgent: daysLeft <= 2, url: `${ORIGIN}/courses/20441/assignment/${11 + i}`,
    })),
    exams: [
      { course: "מבוא למדמ״ח", color: "#2f5bd3", moed: "א", daysLeft: 30, when: "בעוד 30 ימים", url: `${ORIGIN}/courses/20441` },
      { course: "אלגברה לינארית", color: "#12855a", moed: "א", daysLeft: 44, when: "בעוד 44 ימים", url: `${ORIGIN}/courses/20109` },
    ],
    reading: [1, 2, 3, 4, 5, 6].map((n) => ({ course: `קורס ${n}`, color: colours[n % 4], label: `שבוע 8: פרקים ${n}–${n + 2} בספר הלימוד המרכזי של הקורס`, url: `${ORIGIN}/courses/${n}` })),
  };
}
