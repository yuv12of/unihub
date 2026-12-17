import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildFromFeed, type PrivateFeed } from "@/lib/privateFeed";
import { sessionKey } from "@/lib/planner";
import { relativeDays, semester } from "@/lib/semester";
import { fromIsraelLocal, range } from "@/lib/time";
import { currentStreak, widgetPayload, type WidgetExtras } from "@/lib/widget";
import { courseRows, prefs, routines } from "./fixtures/owner";

const ORIGIN = "https://unihub.test";
const EXTRAS: WidgetExtras = { origin: ORIGIN, restDays: [], roughDays: [], cardsDue: 0, readings: [] };

type Ev = PrivateFeed["events"][number];
const ev = (date: string, start: string | null, end: string | null, extra: Partial<Ev> = {}): Ev => ({
  id: `${date}-${start}-${extra.title ?? ""}`, date, start_time: start, end_time: end, title: "אירוע", kind: "custom",
  course_code: null, location: null, cancelled: false, source: "manual", ...extra,
});

const feedOf = (o: {
  session_status?: PrivateFeed["session_status"]; session_minutes?: PrivateFeed["session_minutes"]; off_days?: string[];
  progress?: PrivateFeed["progress"]; exams?: PrivateFeed["exams"]; events?: Ev[]; courses?: boolean; updates?: number;
} = {}): PrivateFeed => ({
  routines: o.courses === false ? [] : routines,
  routine_logs: [],
  off_days: o.off_days ?? [],
  courses: o.courses === false ? [] : (courseRows as unknown as PrivateFeed["courses"]),
  accounts_pending: 0,
  prefs: o.courses === false ? null : prefs,
  progress: o.progress ?? [],
  exams: o.exams ?? [],
  events: o.events ?? [],
  session_status: o.session_status ?? {},
  session_minutes: o.session_minutes ?? {},
  updates_pending: o.updates ?? 0,
  mails: [],
  cards_due: 0,
  subscriptions: [],
});

/** Freezes the clock at an Israel wall-clock moment and builds the plan the way the route will. */
function at(local: string, feed: PrivateFeed, extras: Partial<WidgetExtras> = {}) {
  const ms = fromIsraelLocal(local)!;
  vi.setSystemTime(ms);
  const built = buildFromFeed(feed);
  const [date, hm] = local.split("T");
  const [h, m] = hm.split(":").map(Number);
  return { built, payload: widgetPayload(built, { date, minutes: h * 60 + m, ms }, { ...EXTRAS, ...extras }) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("widgetPayload", () => {
  const SUNDAY = "2026-10-25T09:10";
  const feed = () =>
    feedOf({
      events: [
        ev("2026-10-25", "18:00", "21:00", { kind: "tutorial", course_code: "20109", title: "מפגש אלגברה", location: "זום" }),
        ev("2026-10-25", "16:00", "16:30", { title: "רופא", location: "קליניקה" }),
        ev("2026-10-25", "17:00", "18:00", { title: "מבוטל", cancelled: true }),
        ev("2026-10-25", null, null, { title: "כל היום" }),
        ev("2026-10-25", "19:00", "20:00", { kind: "other", title: "שעת מענה", source: "sheilta" }),
      ],
    });

  it("Sunday 25.10.2026 09:10: the rail is in time order and the 09:00 session is first", () => {
    const { payload } = at(SUNDAY, feed());
    const ms = payload.items.map((i) => i.startMs);
    expect(ms).toEqual([...ms].sort((a, b) => a - b));
    expect(payload.state).toBe("normal");
    expect(payload.stateLabel).toBeNull();
    const study = payload.items.filter((i) => i.kind === "study");
    // the 08:00 wake-up routine is a real rail row and comes before the first session
    expect(payload.items[0]).toMatchObject({ kind: "routine", startMs: fromIsraelLocal("2026-10-25T08:00") });
    expect(payload.items.indexOf(study[0])).toBe(1);
    expect(study[0]).toMatchObject({ kind: "study", time: range("09:00", "10:30"), startMs: fromIsraelLocal("2026-10-25T09:00"), endMs: fromIsraelLocal("2026-10-25T10:30"), url: ORIGIN + "/?focus=1" });
    expect(payload.at).toBe(new Date(fromIsraelLocal(SUNDAY)!).toISOString());
    expect(payload.dateLabel).toMatch(/25/);
    expect(payload.links).toEqual({ app: ORIGIN + "/", focus: ORIGIN + "/?focus=1", log: ORIGIN + "/?log=1", add: ORIGIN + "/?add=1", study: ORIGIN + "/study", calendar: ORIGIN + "/semester" });
  });

  it("no sleep, meal, skipped, cancelled or all-day rows", () => {
    const base = at(SUNDAY, feed());
    const skipKey = sessionKey(base.built.plan.sessions.find((s) => s.date === "2026-10-25")!);
    const { payload } = at(SUNDAY, { ...feed(), session_status: { [skipKey]: "skipped" } });
    const titles = payload.items.map((i) => i.title);
    expect(titles.some((t) => /sleep|lunch|dinner|breakfast/.test(t))).toBe(false);
    expect(titles).not.toContain("מבוטל");
    expect(titles).not.toContain("כל היום");
    expect(titles).not.toContain("שעת מענה");
    expect(payload.items.filter((i) => i.kind === "study")).toHaveLength(base.payload.items.filter((i) => i.kind === "study").length - 1);
    expect(payload.items.some((i) => i.kind === "routine" && /wake/.test(i.title))).toBe(true);
  });

  it("a routine that runs to 24:00 ends at the next midnight", () => {
    const { payload } = at(SUNDAY, feed());
    const wind = payload.items.find((i) => /wind-down/.test(i.title))!;
    expect(wind.endMs).toBe(fromIsraelLocal("2026-10-26T00:00"));
    expect(wind.time).toBe(range("23:15", "24:00"));
  });

  it("a tutorial is a meetup that opens its room", () => {
    const { payload } = at(SUNDAY, feed());
    const meet = payload.items.find((i) => i.kind === "meetup")!;
    expect(meet.url).toBe(`${ORIGIN}/meetup/20109/2026-10-25`);
    expect(meet.title).toBe("מפגש אלגברה");
    expect(meet.sub).toBe("זום");
    expect(meet.color).toBe("#2f5bd3");
    const plain = payload.items.find((i) => i.title === "רופא")!;
    expect(plain).toMatchObject({ kind: "event", url: ORIGIN + "/semester", color: "#535e75" });
  });

  it("done sessions are marked done", () => {
    const base = at(SUNDAY, feed());
    const first = base.built.plan.sessions.find((s) => s.date === "2026-10-25")!;
    const { payload } = at(SUNDAY, { ...feed(), session_status: { [sessionKey(first)]: "done" } });
    const studies = payload.items.filter((i) => i.kind === "study");
    expect(studies[0].done).toBe(true);
    expect(studies.slice(1).every((i) => !i.done)).toBe(true);
  });

  it("deadlines: open ones in the next 21 days, soonest first, at most 6, urgent at two days", () => {
    const progress = [{ course_code: "20109", semester: semester.semester, n: "02", status: "submitted" as const, grade: null, due_override: null }];
    const { payload } = at("2026-12-10T09:10", feedOf({ progress }));
    const d = payload.deadlines;
    expect(d).toHaveLength(6);
    expect(d.map((x) => x.daysLeft)).toEqual([...d.map((x) => x.daysLeft)].sort((a, b) => a - b));
    expect(d.find((x) => x.url.endsWith("/courses/20109/assignment/02"))).toBeUndefined();
    expect(d[0]).toMatchObject({ daysLeft: 0, when: relativeDays(0), urgent: true });
    expect(d[0].label).toMatch(/^ממ״ן \d\d$/);
    expect(d.find((x) => x.daysLeft === 7)).toMatchObject({ urgent: false, when: relativeDays(7), label: "ממ״ח 03", course: "Algebra", color: "#2f5bd3", weight: 1, url: ORIGIN + "/courses/20109/assignment/03" });
    expect(payload.deadlines.every((x) => x.daysLeft <= 21)).toBe(true);
  });

  it("deadlines: two days out is urgent, three is not", () => {
    const { payload } = at("2026-11-10T09:10", feedOf());
    const byDays = Object.fromEntries(payload.deadlines.map((x) => [x.daysLeft, x.urgent]));
    expect(byDays[2]).toBe(true);
    expect(byDays[16]).toBe(false);
  });

  it("exams: the next two with days left", () => {
    const exams = [
      { course_code: "20109", moed: "א", date: "2027-02-10", start_time: "09:00", semester: semester.semester },
      { course_code: "20474", moed: "א", date: "2027-02-14", start_time: null, semester: semester.semester },
      { course_code: "20407", moed: "א", date: "2027-02-20", start_time: null, semester: semester.semester },
    ];
    const { payload } = at(SUNDAY, feedOf({ exams }));
    expect(payload.exams).toHaveLength(2);
    expect(payload.exams[0]).toEqual({ course: "Algebra", color: "#2f5bd3", moed: "א", daysLeft: 108, when: relativeDays(108), url: ORIGIN + "/courses/20109" });
    expect(payload.exams[1].course).toBe("Calculus");
  });

  it("week: seven days Sunday-first, today flagged, done and planned in minutes, goal 1200", () => {
    const early = at(SUNDAY, feedOf());
    const base = at("2026-10-28T09:10", feedOf());
    const keyOf = (s: (typeof base.built.plan.sessions)[number]) => sessionKey(s);
    const sun = early.built.plan.sessions.find((s) => s.date === "2026-10-25")!;
    const mon = early.built.plan.sessions.find((s) => s.date === "2026-10-26")!;
    const { payload } = at("2026-10-28T09:10", feedOf({ session_status: { [keyOf(sun)]: "done", [keyOf(mon)]: "done" }, session_minutes: { [keyOf(sun)]: 90, [keyOf(mon)]: 60 } }));
    const w = payload.week;
    expect(w.days.map((d) => d.letter)).toEqual(["א", "ב", "ג", "ד", "ה", "ו", "ש"]);
    expect(w.days.map((d) => d.today)).toEqual([false, false, false, true, false, false, false]);
    expect(w.days[0].minutes).toBe(90);
    expect(w.days[1].minutes).toBe(60);
    expect(w.goal).toBe(1200);
    expect(w.done).toBe(150);
    const left = base.built.plan.sessions.filter((s) => s.date >= "2026-10-28" && s.date <= "2026-10-31").filter((s) => s.date > "2026-10-28" || s.end > "09:10");
    expect(w.planned).toBe(left.reduce((n, s) => n + s.minutes, 0));
    expect(w.planned).toBeGreaterThan(0);
    expect(w.streak).toBe(0);
  });

  it("rest day: nothing on the rail, everything else filled", () => {
    const { payload } = at(SUNDAY, feed(), { restDays: ["2026-10-25"], roughDays: ["2026-10-25"], cardsDue: 4 });
    expect(payload).toMatchObject({ state: "rest", stateLabel: "יום מנוחה", items: [] });
    expect(payload.deadlines.length).toBeGreaterThan(0);
    expect(payload.week.days).toHaveLength(7);
    expect(payload.counts.cards).toBe(4);
  });

  it("a manual day off: no plan, called יום מנוחה as the app calls it, its state kept apart", () => {
    const { payload } = at(SUNDAY, feed(), { roughDays: ["2026-10-25"] });
    expect(payload).toMatchObject({ state: "off", stateLabel: "יום מנוחה", items: [] });
    expect(payload.deadlines.length).toBeGreaterThan(0);
  });

  it("a user with no courses gets an empty, valid payload", () => {
    const { payload } = at(SUNDAY, feedOf({ courses: false }));
    expect(payload).toMatchObject({ v: 1, state: "normal", items: [], deadlines: [], exams: [], reading: [] });
    expect(payload.week.goal).toBeNull();
    expect(payload.week.days).toHaveLength(7);
    expect(payload.week.streak).toBe(0);
    expect(JSON.parse(JSON.stringify(payload))).toEqual(payload);
  });

  it("summer time: an event on 28.3.2027 moves by the clock change", () => {
    const events = [ev("2027-03-21", "09:00", "10:00"), ev("2027-03-28", "09:00", "10:00")];
    const a = at("2027-03-21T08:00", feedOf({ events })).payload.items.find((i) => i.kind === "event")!;
    const b = at("2027-03-28T08:00", feedOf({ events })).payload.items.find((i) => i.kind === "event")!;
    expect(a.startMs).toBe(fromIsraelLocal("2027-03-21T09:00"));
    expect(b.startMs).toBe(fromIsraelLocal("2027-03-28T09:00"));
    expect(b.startMs - a.startMs).toBe(7 * 86_400_000 - 3_600_000);
    expect(b.endMs - b.startMs).toBe(3_600_000);
  });

  it("reading: each course's latest week row that has started", () => {
    const readings = [
      { course_code: "20109", ref: "w1", starts: "2026-10-18", label: "שבוע 1" },
      { course_code: "20109", ref: "w2", starts: "2026-10-25", label: "שבוע 2" },
      { course_code: "20109", ref: "w3", starts: "2026-11-01", label: "שבוע 3" },
    ];
    const { payload } = at(SUNDAY, feedOf(), { readings });
    expect(payload.reading).toEqual([{ course: "Algebra", color: "#2f5bd3", label: "שבוע 2", url: ORIGIN + "/courses/20109" }]);
  });

  it("reading follows weekFor: before the first week, week 1; rows without a start date, the first row", () => {
    const before = [
      { course_code: "20109", ref: "w1", starts: "2026-11-01", label: "שבוע 1" },
      { course_code: "20109", ref: "w2", starts: "2026-11-08", label: "שבוע 2" },
    ];
    expect(at(SUNDAY, feedOf(), { readings: before }).payload.reading.map((r) => r.label)).toEqual(["שבוע 1"]);
    const undated = [
      { course_code: "20109", ref: "a", starts: null, label: "פרק א" },
      { course_code: "20109", ref: "b", starts: null, label: "פרק ב" },
    ];
    expect(at(SUNDAY, feedOf(), { readings: undated }).payload.reading.map((r) => r.label)).toEqual(["פרק א"]);
  });

  it("an event whose start time does not parse is left out", () => {
    const events = [ev("2026-10-25", "ab:cd", "17:00", { title: "שבור" }), ev("2026-10-25", "16:00", "16:30", { title: "רופא" })];
    const { payload } = at(SUNDAY, feedOf({ events }));
    expect(payload.items.map((i) => i.title)).not.toContain("שבור");
    expect(payload.items.map((i) => i.title)).toContain("רופא");
  });

  it("course codes are encoded in links", () => {
    const events = [ev("2026-10-25", "18:00", "19:00", { kind: "tutorial", course_code: "20/109 x", title: "מפגש" })];
    const exams = [{ course_code: "20 474", moed: "א", date: "2026-11-10", start_time: null, semester: semester.semester }];
    const { payload } = at(SUNDAY, feedOf({ events, exams }));
    expect(payload.items.find((i) => i.kind === "meetup")!.url).toBe(`${ORIGIN}/meetup/20%2F109%20x/2026-10-25`);
    expect(payload.exams[0].url).toBe(`${ORIGIN}/courses/20%20474`);
  });

  it("counts carry cards and pending updates", () => {
    const { payload } = at(SUNDAY, feedOf({ updates: 3 }), { cardsDue: 7 });
    expect(payload.counts).toEqual({ cards: 7, updates: 3 });
  });
});

describe("currentStreak", () => {
  const set = (...d: string[]) => new Set(d);
  it("counts study days in a row, skipping rest days", () => {
    expect(currentStreak(set("2026-10-22", "2026-10-23", "2026-10-25"), "2026-10-25", ["2026-10-24"])).toBe(3);
  });
  it("counts from yesterday while today has no study yet", () => {
    expect(currentStreak(set("2026-10-23", "2026-10-24"), "2026-10-25", [])).toBe(2);
  });
  it("stops at a gap day", () => {
    expect(currentStreak(set("2026-10-21", "2026-10-23", "2026-10-24", "2026-10-25"), "2026-10-25", [])).toBe(3);
  });
  it("is 0 with no study, or when yesterday is also empty", () => {
    expect(currentStreak(set(), "2026-10-25", ["2026-10-24"])).toBe(0);
    expect(currentStreak(set("2026-10-20"), "2026-10-25", [])).toBe(0);
  });
});
