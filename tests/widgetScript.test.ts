import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/widget.js/route";
import { widgetLoaderSource, widgetRun, widgetScriptSource } from "@/lib/widgetScript";
import type { WidgetPayload } from "@/lib/widget";
import { HOUR, KEY, LONG_TITLES, MIN, NOW, ORIGIN, TIMES, TITLES, emptyPayload, longPayload, payload } from "./fixtures/widgetPayload";
import { CODE_CACHE, DENIED_GLOBALS, HIDDEN_GLOBALS, PAYLOAD_CACHE, colourOf, fontOf, installScriptable, nodes, texts, uninstallScriptable, urls, type FakeNode, type ScriptableOpts } from "./helpers/scriptableFake";

const REFUSED = "המפתח הוחלף. העתיקו סקריפט חדש מההגדרות";
const OLD = "הנתונים לא עדכניים";
const OFFLINE = "אין חיבור";
const BROKEN = "משהו השתבש";
const HIGHLIGHT = "#ffe14d";
/** "+N" isolated left to right, so a Hebrew line does not draw it as "N+". */
const MORE = (n: number) => `\u2066+${n}\u2069`;

type Opts = Partial<ScriptableOpts>;
const ok = (body: unknown = payload()) => ({ status: 200, body });

/** Runs the widget under the fake; never lets an exception through unnoticed. */
async function draw(opts: Opts = {}) {
  const s = installScriptable({ family: "small", now: NOW, response: ok(), ...opts });
  await widgetRun({ origin: ORIGIN, key: KEY });
  return { ...s, w: s.widget() };
}

const cached = (atMs: number, p: WidgetPayload = payload()) => ({ [PAYLOAD_CACHE]: JSON.stringify({ ...p, at: new Date(atMs).toISOString() }) });
const textNode = (w: FakeNode, t: string) => nodes(w).find((n) => n.type === "text" && n.text === t);
/** The horizontal stack that directly holds a text. */
const rowOf = (w: FakeNode, t: string) => nodes(w).find((n) => n.type === "stack" && n.children.some((c) => c.text === t))!;
const timers = (w: FakeNode) => nodes(w).filter((n) => n.type === "date" && n.props.applyTimerStyle);

afterEach(() => uninstallScriptable());

describe("widget script: data", () => {
  it("asks /api/widget with the key in the Authorization header only", async () => {
    const { requests } = await draw();
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe(`${ORIGIN}/api/widget`);
    expect(requests[0].url).not.toMatch(/[?#]/);
    expect(requests[0].headers).toEqual({ Authorization: `Bearer ${KEY}` });
    expect(requests[0].timeoutInterval).toBe(10);
  });

  it("a good answer is cached for next time", async () => {
    const { files } = await draw();
    expect(JSON.parse(files[PAYLOAD_CACHE])).toEqual(payload());
  });

  it("401: the refused-key line over the cached payload", async () => {
    const { w, completed } = await draw({ response: { status: 401, body: { error: "unauthorized" } }, files: cached(NOW - 10 * MIN) });
    expect(texts(w)).toContain(REFUSED);
    expect(texts(w)).toContain(TITLES[1]);
    expect(texts(w)).not.toContain(OLD);
    expect(completed()).toBe(1);
  });

  it("401 with no cache: the refused-key line alone", async () => {
    const { w } = await draw({ response: { status: 401, body: { error: "unauthorized" } } });
    expect(texts(w)).toEqual([REFUSED]);
  });

  it("offline with a 4-hour-old cache: the old-data line", async () => {
    const { w } = await draw({ response: "offline", files: cached(NOW - 4 * HOUR) });
    expect(texts(w)).toContain(OLD);
    expect(texts(w)).toContain(TITLES[1]);
  });

  it("offline with a 1-hour-old cache: no such line", async () => {
    const { w } = await draw({ response: "offline", files: cached(NOW - HOUR) });
    expect(texts(w)).not.toContain(OLD);
    expect(texts(w)).not.toContain(REFUSED);
    expect(texts(w)).toContain(TITLES[1]);
  });

  it("a 503 or a body that is not a v1 payload is the offline path, not a refused key", async () => {
    for (const response of [{ status: 503, body: { error: "unavailable" } }, { status: 200, body: "<html>" }, { status: 200, body: { v: 2 } }]) {
      const { w, files } = await draw({ response, files: cached(NOW - 4 * HOUR) });
      expect(texts(w)).toContain(OLD);
      expect(texts(w)).not.toContain(REFUSED);
      expect(JSON.parse(files[PAYLOAD_CACHE]).at).toBe(new Date(NOW - 4 * HOUR).toISOString());
      uninstallScriptable();
    }
  });

  it("offline, no cache: אין חיבור", async () => {
    const { w, completed } = await draw({ response: "offline" });
    expect(texts(w)).toEqual([OFFLINE]);
    expect(completed()).toBe(1);
  });

  it("an unexpected error draws משהו השתבש with the message, never a throw", async () => {
    const broken = { ...payload(), items: "nope" };
    const { w, completed } = await draw({ response: ok(broken) });
    const t = texts(w);
    expect(t[0]).toBe("משהו השתבש");
    expect(t[1]).toMatch(/\S/);
    expect(completed()).toBe(1);
  });
});

describe("widget script: next", () => {
  it("next, small: the item on now, marked עכשיו, with its link", async () => {
    const { w } = await draw();
    expect(texts(w)).toEqual(expect.arrayContaining(["עכשיו", TITLES[1], TIMES[1]]));
    expect(texts(w)).not.toContain(TITLES[2]);
    expect(w.url).toBe(`${ORIGIN}/?focus=1`);
    expect(urls(w)).toEqual([`${ORIGIN}/?focus=1`]);
    expect(timers(w)).toHaveLength(0);
  });

  it("the highlight marks only the עכשיו label", async () => {
    const { w } = await draw();
    const lit = nodes(w).filter((n) => colourOf(n.props.backgroundColor)?.light === HIGHLIGHT);
    expect(lit).toHaveLength(1);
    expect(texts(lit[0])).toEqual(["עכשיו"]);
    expect(colourOf(lit[0].props.backgroundColor)).toEqual({ light: "#ffe14d", dark: "#ffd92e" });
    expect(colourOf(textNode(w, "עכשיו")!.props.textColor)?.light).toBe("#16213a");
    expect(colourOf(w.props.backgroundColor)).toEqual({ light: "#f4f6f9", dark: "#0c1322" });
  });

  it("before the first open item: הבא with a live countdown to its start, no highlight", async () => {
    // the fixture's first item (a morning routine) is already done, so the study session is next
    const { w } = await draw({ response: ok(payload(NOW + 3 * HOUR)) });
    expect(texts(w)).toEqual(expect.arrayContaining(["הבא", TITLES[1], TIMES[1]]));
    expect(texts(w)).not.toContain("עכשיו");
    expect(texts(w)).not.toContain(TITLES[0]);
    const t = timers(w);
    expect(t).toHaveLength(1);
    expect((t[0].props.date as Date).getTime()).toBe(NOW + 3 * HOUR - 30 * MIN);
    expect(nodes(w).some((n) => colourOf(n.props.backgroundColor)?.light === HIGHLIGHT)).toBe(false);
    expect(w.url).toBe(`${ORIGIN}/?focus=1`);
  });

  it("after the last item: סיימת להיום", async () => {
    const { w } = await draw({ response: ok(payload(NOW - 7 * HOUR)) });
    expect(texts(w)).toContain("סיימת להיום");
    expect(texts(w)).not.toContain(TITLES[4]);
    expect(w.url).toBe(`${ORIGIN}/`);
  });

  it("a finished item is never now: the next open item is shown as הבא with its timer", async () => {
    const p = payload();
    p.items[1] = { ...p.items[1], done: true };
    const { w } = await draw({ response: ok(p) });
    expect(texts(w)).toEqual(expect.arrayContaining(["הבא", TITLES[2], TIMES[2]]));
    expect(texts(w)).not.toContain("עכשיו");
    expect(texts(w)).not.toContain(TITLES[1]);
    expect((timers(w)[0].props.date as Date).getTime()).toBe(NOW + 90 * MIN);
    expect(w.url).toBe(`${ORIGIN}/meetup/20109/2026-12-17`);
  });

  it("all remaining items done: סיימת להיום", async () => {
    const p = payload();
    p.items = p.items.map((i) => ({ ...i, done: true }));
    const { w } = await draw({ family: "medium", response: ok(p) });
    expect(texts(w)).toContain("סיימת להיום");
    expect(texts(w)).not.toContain(TITLES[2]);
  });

  it("an empty normal day: אין תוכנית להיום", async () => {
    const { w } = await draw({ response: ok({ ...payload(), items: [] }) });
    expect(texts(w)).toContain("אין תוכנית להיום");
  });

  it("rest and rough days draw the state line", async () => {
    for (const [state, stateLabel] of [["rest", "יום מנוחה"], ["off", "יום מנוחה"]] as const) {
      for (const family of ["small", "medium", "accessoryRectangular", "accessoryInline"]) {
        const { w } = await draw({ family, response: ok({ ...payload(), state, stateLabel, items: [] }) });
        expect(texts(w)).toContain(stateLabel);
        uninstallScriptable();
      }
    }
  });

  it("next, medium: the main item and the two after it", async () => {
    const { w } = await draw({ family: "medium" });
    const t = texts(w);
    expect(t).toEqual(expect.arrayContaining(["עכשיו", TITLES[1], TITLES[2], TIMES[2], TITLES[3], TIMES[3]]));
    expect(t).not.toContain(TITLES[0]);
    expect(t).not.toContain(TITLES[4]);
    expect(t.indexOf(TITLES[1])).toBeLessThan(t.indexOf(TITLES[2]));
    expect(t.indexOf(TITLES[2])).toBeLessThan(t.indexOf(TITLES[3]));
    expect(rowOf(w, TITLES[2]).url).toBe(`${ORIGIN}/meetup/20109/2026-12-17`);
    expect(rowOf(w, TITLES[3]).url).toBe(`${ORIGIN}/semester`);
    expect(w.url).toBe(`${ORIGIN}/?focus=1`);
  });

  it("Lock Screen rectangle and inline draw the same item", async () => {
    const rect = await draw({ family: "accessoryRectangular" });
    expect(texts(rect.w).join(" ")).toContain(TITLES[1]);
    expect(texts(rect.w).join(" ")).toContain("עכשיו");
    expect(rect.w.url).toBe(`${ORIGIN}/?focus=1`);
    expect(rect.w.props.backgroundColor).toBeUndefined();
    uninstallScriptable();
    const inline = await draw({ family: "accessoryInline" });
    expect(texts(inline.w)).toEqual([`עכשיו · ${TITLES[1]}`]);
    expect(inline.w.url).toBe(`${ORIGIN}/?focus=1`);
    expect(inline.w.props.backgroundColor).toBeUndefined();
  });

  it("Lock Screen inline keeps its item with old data, and says only המפתח הוחלף for a refused key", async () => {
    const old = await draw({ family: "accessoryInline", response: "offline", files: cached(NOW - 4 * HOUR) });
    expect(texts(old.w)).toEqual([`עכשיו · ${TITLES[1]}`]);
    uninstallScriptable();
    const refused = await draw({ family: "accessoryInline", response: { status: 401, body: { error: "unauthorized" } }, files: cached(NOW - 10 * MIN) });
    expect(texts(refused.w)).toEqual(["המפתח הוחלף"]);
    uninstallScriptable();
    const alone = await draw({ family: "accessoryInline", response: { status: 401, body: { error: "unauthorized" } } });
    expect(texts(alone.w)).toEqual(["המפתח הוחלף"]);
  });

  it("Lock Screen rectangle shows the old-data and refused-key notes", async () => {
    const old = await draw({ family: "accessoryRectangular", response: "offline", files: cached(NOW - 4 * HOUR) });
    expect(texts(old.w)).toEqual(expect.arrayContaining([TITLES[1], OLD]));
    uninstallScriptable();
    const refused = await draw({ family: "accessoryRectangular", response: { status: 401, body: { error: "unauthorized" } }, files: cached(NOW - 10 * MIN) });
    expect(texts(refused.w)).toEqual(expect.arrayContaining([TITLES[1], REFUSED]));
  });

  it("Lock Screen rectangle counts down to the next item", async () => {
    const { w } = await draw({ family: "accessoryRectangular", response: ok(payload(NOW + 3 * HOUR)) });
    expect(texts(w).join(" ")).toContain("הבא");
    expect(timers(w)).toHaveLength(1);
  });

  it("picks now/next by epoch ms, whatever the phone's time zone", async () => {
    const tz = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      const { w } = await draw({ family: "medium" });
      expect(texts(w)).toEqual(expect.arrayContaining(["עכשיו", TITLES[1], TITLES[2], TITLES[3]]));
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });

  it("an unknown or missing Parameter draws next", async () => {
    for (const param of ["nonsense", "", "  ", undefined]) {
      const { w } = await draw({ param });
      expect(texts(w)).toEqual(expect.arrayContaining(["עכשיו", TITLES[1]]));
      uninstallScriptable();
    }
  });

  it("refreshes at the next item boundary or in 15 minutes, whichever is sooner", async () => {
    const a = await draw();
    expect((a.w.props.refreshAfterDate as Date).getTime()).toBe(NOW + 15 * MIN);
    uninstallScriptable();
    const b = await draw({ response: ok(payload(NOW + 5 * MIN + 150 * MIN)) });
    expect((b.w.props.refreshAfterDate as Date).getTime()).toBe(NOW + 5 * MIN);
  });
});

const FAMILIES = ["small", "medium", "large", "extraLarge", "accessoryRectangular", "accessoryCircular", "accessoryInline"];
const PARAMS = ["next", "today", "deadlines", "week", "actions", "board", undefined, "nonsense", "week flip"];
const TYPE_SCALE = [11, 13, 15, 17, 20, 28, 34];
const INK = { light: "#16213a", dark: "#e6ebf5" };
const SOFT = { light: "#535e75", dark: "#a3aec5" };
const RULE = { light: "#e2e7ef", dark: "#232e46" };
const restPayload = () => ({ ...payload(), state: "rest" as const, stateLabel: "יום מנוחה", items: [] });
const lit = (w: FakeNode) => nodes(w).filter((n) => colourOf(n.props.backgroundColor)?.light === HIGHLIGHT);
const sizeOf = (n: FakeNode) => n.props.size as { width: number; height: number } | undefined;
/** Rows of a list: stacks that start (or end) with a 3-pt colour bar. */
const listRows = (w: FakeNode) => nodes(w).filter((n) => n.type === "stack" && n.children.some((c) => c.type === "stack" && sizeOf(c)?.width === 3));
const tree = async (opts: Opts) => {
  const { w } = await draw(opts);
  const out = JSON.stringify(w);
  uninstallScriptable();
  return out;
};

describe("widget script: every widget × size", () => {
  it("every Parameter × family × payload draws something, never the error, in the type scale", async () => {
    const payloads = { normal: payload, empty: emptyPayload, long: longPayload, rest: restPayload };
    for (const [kind, make] of Object.entries(payloads)) {
      for (const param of PARAMS) {
        for (const family of FAMILIES) {
          const label = `${param} × ${family} × ${kind}`;
          const { w, completed } = await draw({ family, param, pad: family === "extraLarge", response: ok(make()) });
          expect(texts(w), label).not.toContain("משהו השתבש");
          expect(nodes(w).some((n) => n.type === "text" || n.type === "image"), label).toBe(true);
          expect(completed(), label).toBe(1);
          for (const n of nodes(w)) {
            const f = fontOf(n.props.font);
            if (f) expect(TYPE_SCALE, `${label}: ${n.text}`).toContain(f.size);
            if (n.props.minimumScaleFactor !== undefined) expect(n.props.minimumScaleFactor as number, label).toBeGreaterThanOrEqual(0.8);
          }
          uninstallScriptable();
        }
      }
    }
  }, 30_000);
});

describe("widget script: today", () => {
  it("today, large: at most 7 rows, each title one line, done rows dimmed", async () => {
    const p = longPayload();
    const { w } = await draw({ family: "large", param: "today", language: "he", response: ok(p) });
    expect(texts(w)).toContain("היום");
    const drawn = p.items.filter((i) => textNode(w, i.title));
    expect(drawn.length).toBeGreaterThanOrEqual(5);
    expect(drawn.length).toBeLessThanOrEqual(7);
    expect(listRows(w).length).toBeLessThanOrEqual(7);
    expect(drawn.some((i) => i.done)).toBe(true);
    for (const it of drawn) {
      const t = textNode(w, it.title)!;
      expect(t.props.lineLimit).toBe(1);
      if (it.done) {
        expect(t.props.textOpacity as number).toBeLessThan(1);
        expect(texts(rowOf(w, it.title))).toContain("✓");
      } else {
        expect(t.props.textOpacity).toBeUndefined();
        expect(texts(rowOf(w, it.title))).not.toContain("✓");
      }
    }
    // the item on now (the 9th) is drawn with the pill, the only highlight
    expect(texts(rowOf(w, LONG_TITLES[8]))).toContain("עכשיו");
    expect(lit(w)).toHaveLength(1);
    // the items after the window are counted
    expect(texts(w).some((t) => /^\u2066\+\d+\u2069$/.test(t))).toBe(true);
  });

  it("today, medium: three rows around now, the done one ticked", async () => {
    const { w } = await draw({ family: "medium", param: "today" });
    expect(texts(w)).toEqual(expect.arrayContaining(["היום", TITLES[0], TITLES[1], TITLES[2], "✓", "עכשיו", MORE(2)]));
    expect(texts(w)).not.toContain(TITLES[3]);
    expect(listRows(w)).toHaveLength(3);
  });

  it("today: an empty day, a rest day", async () => {
    const empty = await draw({ family: "medium", param: "today", response: ok(emptyPayload()) });
    expect(texts(empty.w)).toContain("אין תוכנית להיום");
    uninstallScriptable();
    const rest = await draw({ family: "large", param: "today", response: ok(restPayload()) });
    expect(texts(rest.w)).toContain("יום מנוחה");
    expect(listRows(rest.w)).toHaveLength(0);
  });

  it("per-row links from medium up", async () => {
    const { w } = await draw({ family: "large", param: "today" });
    const drawn = payload().items.filter((i) => textNode(w, i.title));
    expect(drawn).toHaveLength(5);
    for (const it of drawn) expect(rowOf(w, it.title).url).toBe(it.url);
    expect(urls(w)).toEqual(expect.arrayContaining(drawn.map((i) => i.url)));
  });

  it("small and Lock Screen sizes carry only the widget's link", async () => {
    const dl = await draw({ family: "small", param: "deadlines" });
    expect(urls(dl.w)).toEqual([payload().deadlines[0].url]);
    uninstallScriptable();
    const week = await draw({ family: "small", param: "week" });
    expect(urls(week.w)).toEqual([`${ORIGIN}/`]);
    uninstallScriptable();
    const circle = await draw({ family: "accessoryCircular", param: "week" });
    expect(urls(circle.w)).toEqual([`${ORIGIN}/`]);
    uninstallScriptable();
    const timer = await draw({ family: "small", param: "actions" });
    expect(urls(timer.w)).toEqual([`${ORIGIN}/?focus=1`]);
  });
});

describe("widget script: deadlines", () => {
  it("deadlines: only the urgent one carries the highlight", async () => {
    for (const family of ["small", "medium", "large"]) {
      const { w } = await draw({ family, param: "deadlines" });
      expect(lit(w), family).toHaveLength(1);
      expect(texts(lit(w)[0]), family).toEqual(["בעוד יומיים"]);
      uninstallScriptable();
    }
  });

  it("deadlines, small: the title column takes all the free space (no second flexible spacer)", async () => {
    const { w } = await draw({ family: "small", param: "deadlines", language: "he" });
    const r = rowOf(w, "ממ״ן 11");
    const titleRow = nodes(w).find((n) => n.type === "stack" && n.children.some((c) => c.type === "stack" && c.children.includes(r)))!;
    expect(titleRow.children.map((c) => (c.type === "spacer" ? `spacer:${c.props.length}` : c.type))).toEqual(["stack", "spacer:8", "stack"]);
  });

  it("deadlines show their weight and exams their moed", async () => {
    const p = payload();
    const { w } = await draw({ family: "medium", param: "deadlines", language: "he", response: ok({ ...p, deadlines: p.deadlines.slice(0, 2) }) });
    for (const d of p.deadlines.slice(0, 2)) expect(texts(rowOf(w, d.label))).toContain(`משקל ${d.weight}`);
    expect(texts(rowOf(w, "בחינה"))).toEqual(["בחינה", "אינפי", "מועד א", "בעוד 40 ימים"]);
    const r = rowOf(w, "ממ״ן 11").children.map((c) => (c.type === "spacer" ? `spacer:${c.props.length}` : c.text ?? c.type));
    expect(r.slice(-4)).toEqual(["spacer:null", "משקל 3", "spacer:8", "stack"]);
    uninstallScriptable();
    const small = await draw({ family: "small", param: "deadlines" });
    expect(texts(small.w)).toContain("אינפי · משקל 3");
    expect(textNode(small.w, "אינפי · משקל 3")!.props.lineLimit).toBe(1);
  });

  it("deadlines, small: the soonest and the count of the rest", async () => {
    const { w } = await draw({ family: "small", param: "deadlines" });
    expect(texts(w)).toEqual(expect.arrayContaining(["הגשות", "ממ״ן 11", "אינפי · משקל 3", "בעוד יומיים", MORE(2)]));
    expect(texts(w)).not.toContain("ממ״ן 12");
    expect(w.url).toBe(payload().deadlines[0].url);
  });

  it("deadlines, medium: three rows, deadlines first then the exam, each with its link", async () => {
    const p = payload();
    const { w } = await draw({ family: "medium", param: "deadlines", response: ok({ ...p, deadlines: p.deadlines.slice(0, 2) }) });
    expect(texts(w)).toEqual(expect.arrayContaining(["ממ״ן 11", "ממ״ן 12", "בחינה", "בעוד 40 ימים"]));
    expect(listRows(w)).toHaveLength(3);
    expect(rowOf(w, "ממ״ן 12").url).toBe(p.deadlines[1].url);
    expect(rowOf(w, "בחינה").url).toBe(p.exams[0].url);
  });

  it("deadlines, medium with three deadlines and an exam: two deadlines, then the next exam last", async () => {
    const p = payload();
    const { w } = await draw({ family: "medium", param: "deadlines", language: "he" });
    expect(listRows(w)).toHaveLength(3);
    const t = texts(w);
    expect(t).toEqual(expect.arrayContaining([p.deadlines[0].label, p.deadlines[1].label, "בחינה", MORE(1)]));
    expect(t).not.toContain(p.deadlines[2].label);
    expect(t.indexOf(p.deadlines[1].label)).toBeLessThan(t.indexOf("בחינה"));
    expect(rowOf(w, "בחינה").url).toBe(p.exams[0].url);
    uninstallScriptable();
    // no exam: three deadlines
    const none = await draw({ family: "medium", param: "deadlines", response: ok({ ...p, exams: [] }) });
    expect(p.deadlines.every((d) => texts(none.w).includes(d.label))).toBe(true);
    uninstallScriptable();
    // one deadline: the exams fill the rest
    const two = { ...p, deadlines: p.deadlines.slice(0, 1), exams: [p.exams[0], { ...p.exams[0], course: "אלגברה", moed: "ב" }] };
    const one = await draw({ family: "medium", param: "deadlines", response: ok(two) });
    expect(listRows(one.w)).toHaveLength(3);
    expect(texts(one.w).filter((x) => x === "בחינה")).toHaveLength(2);
  });

  it("deadlines, large: six deadlines and the exams", async () => {
    const p = longPayload();
    const { w } = await draw({ family: "large", param: "deadlines", response: ok(p) });
    for (const d of p.deadlines) expect(texts(w)).toContain(d.label);
    expect(texts(w).filter((t) => t === "בחינה")).toHaveLength(2);
    expect(listRows(w)).toHaveLength(8);
    expect(lit(w)).toHaveLength(2);
  });

  it("deadlines: none at all, or exams only", async () => {
    const none = await draw({ family: "medium", param: "deadlines", response: ok(emptyPayload()) });
    expect(texts(none.w)).toContain("אין הגשות קרובות");
    uninstallScriptable();
    const exams = { ...emptyPayload(), exams: payload().exams };
    for (const family of ["small", "medium"]) {
      const { w } = await draw({ family, param: "deadlines", response: ok(exams) });
      expect(texts(w), family).toEqual(expect.arrayContaining(["בחינה", family === "small" ? "אינפי · מועד א" : "אינפי", "בעוד 40 ימים"]));
      expect(texts(w), family).not.toContain("אין הגשות קרובות");
      if (family === "small") expect(w.url).toBe(`${ORIGIN}/courses/20474`);
      uninstallScriptable();
    }
  });

  it("deadlines still draw on a rest day", async () => {
    const { w } = await draw({ family: "medium", param: "deadlines", response: ok(restPayload()) });
    expect(texts(w)).toContain("ממ״ן 11");
  });
});

describe("widget script: week", () => {
  it("week: hours and streak words", async () => {
    const { w } = await draw({ family: "small", param: "week" });
    expect(texts(w)).toEqual(expect.arrayContaining(["השבוע", "10.3", "ש׳", "מתוך 20 ש׳", "רצף 4 ימים"]));
    const track = nodes(w).find((n) => colourOf(n.props.backgroundColor)?.light === RULE.light)!;
    expect(colourOf(track.props.backgroundColor)).toEqual(RULE);
    const fill = track.children.find((c) => c.type === "stack")!;
    expect(colourOf(fill.props.backgroundColor)).toEqual(INK);
    expect(sizeOf(fill)!.width / sizeOf(track)!.width).toBeCloseTo(620 / 1200, 1);
    uninstallScriptable();

    const noGoal = payload();
    noGoal.week.goal = null;
    const g = await draw({ family: "small", param: "week", response: ok(noGoal) });
    expect(texts(g.w)).toContain("10.3");
    expect(texts(g.w).some((t) => t.includes("מתוך"))).toBe(false);
    expect(nodes(g.w).some((n) => colourOf(n.props.backgroundColor)?.light === RULE.light)).toBe(false);
  });

  it("week, small with old data: the note takes the streak's line", async () => {
    const { w } = await draw({ family: "small", param: "week", response: "offline", files: cached(NOW - 4 * HOUR) });
    expect(texts(w)).toEqual(expect.arrayContaining(["10.3", OLD]));
    expect(texts(w)).not.toContain("רצף 4 ימים");
  });

  it("week, medium: seven day bars, today in ink, an empty day a 2-pt stub", async () => {
    const { w } = await draw({ family: "medium", param: "week", language: "he" });
    const bars = nodes(w).filter((n) => n.type === "stack" && sizeOf(n)?.width === 10);
    expect(bars).toHaveLength(7);
    expect(bars.map((b) => colourOf(b.props.backgroundColor))).toEqual([SOFT, SOFT, SOFT, SOFT, INK, SOFT, SOFT]);
    const h = bars.map((b) => sizeOf(b)!.height);
    expect(h[5]).toBe(2);
    expect(h[3]).toBe(Math.max(...h));
    expect(h[0]).toBeLessThan(h[1]);
    expect(texts(w)).toEqual(expect.arrayContaining(["השבוע", "10.3", "רצף 4 ימים", "א", "ש"]));
  });

  /** Records the strings the script draws into images, passing every call on to the strict fake. */
  const spyDrawText = (drawn: string[]) => {
    const Real = (globalThis as unknown as { DrawContext: new () => object }).DrawContext;
    vi.stubGlobal("DrawContext", new Proxy(Real, {
      construct(t, a) {
        const dc = Reflect.construct(t, a) as Record<string, (...x: unknown[]) => unknown>;
        return new Proxy(dc, {
          get: (o, k) => (k === "drawTextInRect" ? (txt: string, r: unknown) => (drawn.push(txt), o.drawTextInRect(txt, r)) : o[k as string]),
          set: (o, k, v) => ((o[k as string] = v), true),
        });
      },
    }));
  };

  it("every Parameter on the Lock Screen circle draws the week ring", async () => {
    const ring = await tree({ family: "accessoryCircular", param: "week" });
    for (const param of ["next", "today", "deadlines", "actions", "board", undefined, "nonsense"]) {
      expect(await tree({ family: "accessoryCircular", param }), String(param)).toBe(ring);
    }
  });

  it("week circle with a refused key: the ring with ! in the centre", async () => {
    const drawn: string[] = [];
    const s = installScriptable({ family: "accessoryCircular", param: "next", now: NOW, response: { status: 401, body: { error: "unauthorized" } }, files: cached(NOW - 10 * MIN) });
    spyDrawText(drawn);
    await widgetRun({ origin: ORIGIN, key: KEY });
    const w = s.widget();
    expect(drawn).toEqual(["!"]);
    expect(nodes(w).filter((n) => n.type === "image")).toHaveLength(1);
    expect(w.url).toBe(`${ORIGIN}/settings#widgets`);
    uninstallScriptable();
    drawn.length = 0;
    installScriptable({ family: "accessoryCircular", param: "week", now: NOW, response: ok() });
    spyDrawText(drawn);
    await widgetRun({ origin: ORIGIN, key: KEY });
    expect(drawn).toEqual(["10.3"]);
  });

  it("week circle with old data: the ring and the hours at half strength", async () => {
    const alphas = async (opts: Opts) => {
      const calls: [string, number][] = [];
      installScriptable({ family: "accessoryCircular", param: "week", now: NOW, response: ok(), ...opts });
      const Real = (globalThis as unknown as { DrawContext: new () => object }).DrawContext;
      vi.stubGlobal("DrawContext", new Proxy(Real, {
        construct(t, a) {
          const dc = Reflect.construct(t, a) as Record<string, (...x: unknown[]) => unknown>;
          return new Proxy(dc, {
            get: (o, k) => (k === "setStrokeColor" || k === "setTextColor" ? (c: { alpha: number }) => (calls.push([k, c.alpha]), o[k](c)) : o[k as string]),
            set: (o, k, v) => ((o[k as string] = v), true),
          });
        },
      }));
      await widgetRun({ origin: ORIGIN, key: KEY });
      uninstallScriptable();
      return calls;
    };
    const fresh = await alphas({});
    expect(fresh).toEqual([["setStrokeColor", 0.3], ["setStrokeColor", 1], ["setTextColor", 1]]);
    const stale = await alphas({ response: "offline", files: cached(NOW - 4 * HOUR) });
    expect(stale).toEqual([["setStrokeColor", 0.15], ["setStrokeColor", 0.5], ["setTextColor", 0.5]]);
  });

  it("week, Lock Screen circle: a drawn ring on the accessory background", async () => {
    const { w } = await draw({ family: "accessoryCircular", param: "week" });
    expect(nodes(w).filter((n) => n.type === "image")).toHaveLength(1);
    expect(w.props.addAccessoryWidgetBackground).toBe(true);
    expect(w.props.backgroundColor).toBeUndefined();
  });
});

describe("widget script: actions", () => {
  it("actions: four links to log, add, focus and study, the last with the count", async () => {
    const { w } = await draw({ family: "medium", param: "actions", language: "he" });
    const tiles = nodes(w).filter((n) => n.type === "stack" && n.url);
    expect(tiles.map((t) => t.url)).toEqual([`${ORIGIN}/?log=1`, `${ORIGIN}/?add=1`, `${ORIGIN}/?focus=1`, `${ORIGIN}/study`]);
    expect(texts(w)).toEqual(expect.arrayContaining(["רישום לימוד", "הוספה מהירה", "טיימר ריכוז", "כרטיסים", "12"]));
    expect(texts(tiles[3])).toEqual(["כרטיסים", "12"]);
    for (const t of tiles) expect(colourOf(t.props.backgroundColor)).toEqual({ light: "#ffffff", dark: "#131c2f" });
  });

  it("actions, small: the timer only", async () => {
    const { w } = await draw({ family: "small", param: "actions" });
    expect(texts(w)).toContain("טיימר ריכוז");
    expect(texts(w)).not.toContain("כרטיסים");
    expect(w.url).toBe(`${ORIGIN}/?focus=1`);
  });
});

describe("widget script: board and fallbacks", () => {
  it("board on iPad holds all four parts", async () => {
    const { w } = await draw({ family: "extraLarge", param: "board", pad: true });
    expect(texts(w)).toEqual(expect.arrayContaining(["היום", "הגשות", "השבוע", "לקריאה השבוע", TITLES[1], "ממ״ן 11", "10.3", "שבוע 8: פרק 3", "בחינה"]));
    expect(lit(w)).toHaveLength(2);
    expect(nodes(w).filter((n) => n.type === "stack" && sizeOf(n)?.width === 10)).toHaveLength(7);
    const p = payload();
    expect(urls(w)).toEqual(expect.arrayContaining([p.items[1].url, p.deadlines[0].url, p.exams[0].url, p.reading[0].url]));
  });

  it("board with a long day stays within its caps", async () => {
    const p = longPayload();
    const { w } = await draw({ family: "extraLarge", param: "board", pad: true, response: ok(p) });
    expect(p.items.filter((i) => textNode(w, i.title)).length).toBeLessThanOrEqual(8);
    expect(p.deadlines.filter((d) => textNode(w, d.label))).toHaveLength(4);
    expect(p.reading.filter((r) => textNode(w, r.label))).toHaveLength(3);
  });

  it("board on a large widget falls back to today", async () => {
    expect(await tree({ family: "large", param: "board" })).toBe(await tree({ family: "large", param: "today" }));
    const { w } = await draw({ family: "large", param: "board" });
    expect(texts(w)).toContain("היום");
    expect(texts(w)).not.toContain("הגשות");
  });

  it("today on small falls back to next", async () => {
    expect(await tree({ family: "small", param: "today" })).toBe(await tree({ family: "small", param: "next" }));
  });

  it("the other fallbacks", async () => {
    expect(await tree({ family: "extraLarge", param: "week" })).toBe(await tree({ family: "large", param: "week" }));
    expect(await tree({ family: "large", param: "actions" })).toBe(await tree({ family: "medium", param: "actions" }));
    expect(await tree({ family: "extraLarge", param: "deadlines" })).toBe(await tree({ family: "large", param: "deadlines" }));
    expect(await tree({ family: "extraLarge", param: "today" })).toBe(await tree({ family: "large", param: "today" }));
    for (const param of ["today", "deadlines", "actions", "board"]) {
      for (const family of ["accessoryRectangular", "accessoryInline"]) {
        expect(await tree({ family, param }), `${param} ${family}`).toBe(await tree({ family, param: "next" }));
      }
    }
    expect(await tree({ family: "accessoryRectangular", param: "week" })).toBe(await tree({ family: "accessoryRectangular", param: "next" }));
  });
});

describe("widget script: right-to-left", () => {
  const titleRow = (w: FakeNode) => rowOf(w, TITLES[1]).children.map((c) => c.type);

  it("a Hebrew device gets every row in reading order", async () => {
    const { w } = await draw({ language: "he" });
    expect(titleRow(w)).toEqual(["stack", "spacer", "text", "spacer"]);
    expect(rowOf(w, TITLES[1]).children[3].props.length).toBeNull();
    expect(textNode(w, TITLES[1])!.props.rightAlignText).toBeUndefined();
    expect(rowOf(w, TIMES[1]).children.map((c) => c.type)).toEqual(["text", "spacer"]);
  });

  it("an English device gets rows reversed and right-aligned", async () => {
    const { w } = await draw({ language: "en" });
    expect(titleRow(w)).toEqual(["spacer", "text", "spacer", "stack"]);
    expect(textNode(w, TITLES[1])!.props.rightAlignText).toBe(true);
    expect(rowOf(w, TIMES[1]).children.map((c) => c.type)).toEqual(["spacer", "text"]);
  });

  it("flip inverts both", async () => {
    const he = await draw({ language: "he", param: "next flip" });
    expect(titleRow(he.w)).toEqual(["spacer", "text", "spacer", "stack"]);
    uninstallScriptable();
    const en = await draw({ language: "en-US", param: "flip" });
    expect(titleRow(en.w)).toEqual(["stack", "spacer", "text", "spacer"]);
    expect(texts(en.w)).toContain(TITLES[1]);
  });
});

describe("widget script: inside the Scriptable app", () => {
  it("presents a medium preview and completes", async () => {
    const s = await draw({ inApp: true });
    expect(s.presented()).toBe("presentMedium");
    expect(texts(s.w)).toContain(TITLES[2]);
    expect(s.completed()).toBe(1);
  });

  it("board previews extra large on an iPad and large on a phone", async () => {
    const pad = await draw({ inApp: true, param: "board", pad: true });
    expect(pad.presented()).toBe("presentExtraLarge");
    uninstallScriptable();
    const phone = await draw({ inApp: true, param: "board" });
    expect(phone.presented()).toBe("presentLarge");
  });
});

describe("/widget.js", () => {
  it("the served source is self-contained", async () => {
    const direct = await draw({ family: "medium" });
    const tree = JSON.stringify(direct.w);
    uninstallScriptable();
    const s = installScriptable({ family: "medium", now: NOW, response: ok() });
    const m = { exports: {} as { run?: (c: { origin: string; key: string }) => Promise<void> } };
    new Function("module", widgetScriptSource())(m);
    expect(typeof m.exports.run).toBe("function");
    await m.exports.run!({ origin: ORIGIN, key: KEY });
    expect(JSON.stringify(s.widget())).toBe(tree);
  });

  it("/widget.js answers JavaScript, no-store, with no key in it", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.text();
    expect(body).toBe(widgetScriptSource());
    expect(body.startsWith("module.exports.run = ")).toBe(true);
    expect(body).not.toMatch(/[0-9a-f]{48}/i);
  });
});

describe("loader", () => {
  const AsyncFunction = (async () => {}).constructor as new (body: string) => () => Promise<void>;
  const runLoader = () => new AsyncFunction(widgetLoaderSource(ORIGIN, KEY))();

  it("the loader holds origin and key, fetches /widget.js, caches it and falls back to the cache", async () => {
    const src = widgetLoaderSource(ORIGIN, KEY);
    expect(src.split(KEY)).toHaveLength(2);
    expect(src).toContain(ORIGIN);

    // online: fetched, cached, run
    const a = installScriptable({ family: "small", now: NOW, response: ok(), script: { status: 200, body: widgetScriptSource() } });
    await runLoader();
    expect(a.requests.map((r) => r.url)).toEqual([`${ORIGIN}/widget.js`, `${ORIGIN}/api/widget`]);
    expect(a.requests[0].headers).toEqual({});
    expect(a.files[CODE_CACHE]).toBe(widgetScriptSource());
    expect(texts(a.widget())).toContain(TITLES[1]);
    uninstallScriptable();

    // offline: the cached code runs
    const b = installScriptable({ family: "small", now: NOW, response: ok(), script: "offline", files: { [CODE_CACHE]: widgetScriptSource() } });
    await runLoader();
    expect(texts(b.widget())).toContain(TITLES[1]);
    uninstallScriptable();

    // a server error page is never cached over good code
    const c = installScriptable({ family: "small", now: NOW, response: ok(), script: { status: 500, body: "oops" }, files: { [CODE_CACHE]: widgetScriptSource() } });
    await runLoader();
    expect(c.files[CODE_CACHE]).toBe(widgetScriptSource());
    expect(texts(c.widget())).toContain(TITLES[1]);
  });

  it("fresh code that does not evaluate is never cached: the cached code runs", async () => {
    const broken = "module.exports.run = async function ( {";
    const s = installScriptable({ family: "small", now: NOW, response: ok(), script: { status: 200, body: broken }, files: { [CODE_CACHE]: widgetScriptSource() } });
    await runLoader();
    expect(s.files[CODE_CACHE]).toBe(widgetScriptSource());
    expect(texts(s.widget())).toContain(TITLES[1]);
  });

  it("fresh code that does not evaluate, and no cache: משהו השתבש with the error's message, never אין חיבור", async () => {
    const s = installScriptable({ family: "small", now: NOW, response: ok(), script: { status: 200, body: "module.exports.run = async function ( {" } });
    await runLoader();
    expect(s.files[CODE_CACHE]).toBeUndefined();
    const t = texts(s.widget());
    expect(t[0]).toBe(BROKEN);
    expect(t[1]).toMatch(/\S/);
    expect(t).not.toContain(OFFLINE);
    expect(fontOf(textNode(s.widget(), t[1])!.props.font)?.size).toBe(11);
    expect(s.completed()).toBe(1);
  });

  it("fresh and cached code that both fail to evaluate: משהו השתבש", async () => {
    const bad = "module.exports.run = async function ( {";
    const s = installScriptable({ family: "small", now: NOW, script: { status: 200, body: bad }, files: { [CODE_CACHE]: bad } });
    await runLoader();
    expect(texts(s.widget())[0]).toBe(BROKEN);
  });

  it("code without a run function: משהו השתבש and why", async () => {
    const s = installScriptable({ family: "small", now: NOW, script: { status: 200, body: "module.exports.go = 1;" } });
    await runLoader();
    expect(texts(s.widget())).toEqual([BROKEN, expect.stringMatching(/run/)]);
    expect(s.completed()).toBe(1);
  });

  it("a run that rejects: משהו השתבש with its message", async () => {
    const s = installScriptable({ family: "small", now: NOW, script: { status: 200, body: "module.exports.run = async () => { throw new Error('boom'); };" } });
    await runLoader();
    expect(texts(s.widget())).toEqual([BROKEN, "boom"]);
    expect(s.completed()).toBe(1);
  });

  it("with neither network nor cache: אין חיבור", async () => {
    for (const script of ["offline", { status: 503, body: "down" }] as const) {
      const s = installScriptable({ family: "small", now: NOW, script });
      await runLoader();
      expect(texts(s.widget())).toEqual([OFFLINE]);
      expect(s.completed()).toBe(1);
      uninstallScriptable();
    }
  });

  it("inside the Scriptable app the last resort is presented, not only set", async () => {
    const s = installScriptable({ family: "small", inApp: true, now: NOW });
    await runLoader();
    expect(s.presented()).toBe("presentSmall");
    expect(texts(s.widget())).toEqual([OFFLINE]);
    expect(s.completed()).toBe(1);
  });

  it("passes its version to run, and waits at most 8 seconds for /widget.js", async () => {
    const body = "module.exports.run = async (c) => { const w = new ListWidget(); w.addText('loader ' + c.loader + ' ' + c.origin); Script.setWidget(w); Script.complete(); };";
    const s = installScriptable({ family: "small", now: NOW, script: { status: 200, body } });
    await runLoader();
    expect(texts(s.widget())).toEqual([`loader 1 ${ORIGIN}`]);
    expect(s.requests[0].timeoutInterval).toBe(8);
  });

  it("has no importModule fallback and writes nothing where the user's scripts are listed", () => {
    const src = widgetLoaderSource(ORIGIN, KEY);
    expect(src).not.toContain("importModule");
    expect(src).not.toContain("documentsDirectory");
  });
});

describe("the Scriptable fake", () => {
  it("refuses API Scriptable does not have", () => {
    installScriptable({ family: "small", now: NOW });
    const g = globalThis as unknown as Record<string, new (...a: unknown[]) => Record<string, unknown>> & { Device: Record<string, unknown> };
    const w = new g.ListWidget();
    expect(() => (w.textColor = 1)).toThrow(TypeError);
    expect(() => (w.backgroundColor = "#ffffff")).toThrow(TypeError);
    expect(() => (w.addTxt as () => void)()).toThrow(TypeError);
    expect(() => (g.Device.isUsingDarkAppearance as () => void)()).toThrow(TypeError);
    expect(() => new g.Color("blue")).toThrow(TypeError);
    const t = (w.addText as (s: string) => Record<string, unknown>)("x");
    expect(() => (t.color = new g.Color("#ffffff"))).toThrow(TypeError);
    expect(() => (w.setPadding as (...n: number[]) => void)(1, 2)).toThrow(TypeError);
    expect(() => (w.backgroundGradient = {})).toThrow(TypeError);
  });

  it("its classes and namespaces take no new properties, and Font hides its name and size", () => {
    installScriptable({ family: "small", now: NOW });
    const g = globalThis as unknown as Record<string, Record<string, unknown>>;
    for (const name of ["Color", "Font", "FileManager", "ListWidget", "Request", "DrawContext", "Path", "Size", "Script", "Device", "config"]) {
      expect(() => (g[name].extra = 1), name).toThrow(TypeError);
    }
    expect(() => (g.Color.dynamic = () => 0)).toThrow(TypeError);
    const f = (g.Font.boldSystemFont as (n: number) => Record<string, unknown>)(12);
    expect(f.name).toBeUndefined();
    expect(f.size).toBeUndefined();
    expect(fontOf(f)).toEqual({ name: "boldSystemFont", size: 12 });
    expect(() => (g.Color as unknown as () => void)()).toThrow(TypeError);
  });

  it("DrawContext and Path check their arguments", () => {
    installScriptable({ family: "small", now: NOW });
    const g = globalThis as unknown as Record<string, new (...a: unknown[]) => Record<string, (...a: unknown[]) => unknown>>;
    const dc = new g.DrawContext();
    const path = new g.Path();
    const rect = new g.Rect(0, 0, 10, 10);
    const pt = new g.Point(1, 1);
    expect(() => dc.fillEllipse(rect)).not.toThrow();
    expect(() => dc.fillEllipse()).toThrow(TypeError);
    expect(() => dc.setLineWidth("3")).toThrow(TypeError);
    expect(() => dc.drawText("x")).toThrow(TypeError);
    expect(() => path.move(pt)).not.toThrow();
    expect(() => path.addLines([pt, pt])).not.toThrow();
    expect(() => path.addLines([pt, 3])).toThrow(TypeError);
    expect(() => path.addArc(pt)).toThrow(TypeError);
    expect(() => dc.addPath(path)).not.toThrow();
    expect(() => dc.addPath({})).toThrow(TypeError);
  });
});

describe("JavaScriptCore has no Node or browser globals", () => {
  const uses = (src: string) => DENIED_GLOBALS.filter((g) => new RegExp(`(?<![\\w$.])${g}(?![\\w$])`).test(src));

  it("the scan finds a denied name", () => {
    expect(uses("const r = await fetch(u); setTimeout(f, 1); x.process(); processed();")).toEqual(["fetch", "setTimeout"]);
  });

  it("neither the served script nor the loader uses one", () => {
    expect(uses(widgetScriptSource())).toEqual([]);
    expect(uses(widgetLoaderSource(ORIGIN, KEY))).toEqual([]);
  });

  it("they are hidden while the fake is installed", () => {
    installScriptable({ family: "small", now: NOW });
    const g = globalThis as unknown as Record<string, unknown>;
    for (const name of HIDDEN_GLOBALS) expect(g[name], name).toBeUndefined();
  });
});

describe("widget script: the visual pass", () => {
  const flexible = (n: FakeNode) => n.type === "spacer" && n.props.length === null;
  const LETTERS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

  it("the error fallback uses the type scale: 15 and 11", async () => {
    const { w } = await draw({ response: ok({ ...payload(), items: "nope" }) });
    const [title, message] = nodes(w).filter((n) => n.type === "text");
    expect(fontOf(title.props.font)).toEqual({ name: "semiboldSystemFont", size: 15 });
    expect(fontOf(message.props.font)).toEqual({ name: "systemFont", size: 11 });
  });

  it("week, small: the progress track hugs the start of its line", async () => {
    for (const [language, order] of [["he", ["stack", "spacer"]], ["en", ["spacer", "stack"]]] as const) {
      const { w } = await draw({ family: "small", param: "week", language });
      const track = nodes(w).find((n) => colourOf(n.props.backgroundColor)?.light === RULE.light)!;
      const parent = nodes(w).find((n) => n.children.includes(track))!;
      expect(parent.type, language).toBe("stack");
      expect(parent.children.map((c) => c.type), language).toEqual(order);
      expect(parent.children.some(flexible), language).toBe(true);
      uninstallScriptable();
    }
  });

  it("actions: four tiles of one height (each grows with the free space), the count at 15 bold", async () => {
    const { w } = await draw({ family: "medium", param: "actions", language: "he" });
    const tiles = nodes(w).filter((n) => n.type === "stack" && n.url);
    expect(tiles).toHaveLength(4);
    for (const t of tiles) {
      expect(t.props.layoutVertically).toBe(true);
      expect(flexible(t.children[0])).toBe(true);
      expect(flexible(t.children[t.children.length - 1])).toBe(true);
    }
    expect(fontOf(textNode(w, "12")!.props.font)).toEqual({ name: "boldSystemFont", size: 15 });
  });

  it("next, large: the main item and the items after it, anchored to the top", async () => {
    const { w } = await draw({ family: "large", param: "next", language: "he" });
    expect(texts(w)).toEqual(expect.arrayContaining(["עכשיו", TITLES[1], TITLES[2], TITLES[3], TITLES[4], TIMES[4]]));
    expect(texts(w)).not.toContain(TITLES[0]);
    expect(w.children.findIndex(flexible)).toBe(w.children.length - 1);
    expect(rowOf(w, TITLES[4]).url).toBe(payload().items[4].url);
    // the hero is what the eye lands on: 20 on large, 17 on small and medium, rows below at 15
    expect(fontOf(textNode(w, TITLES[1])!.props.font)?.size).toBe(20);
    expect(fontOf(textNode(w, TITLES[2])!.props.font)?.size).toBe(15);
    uninstallScriptable();
    for (const family of ["small", "medium"]) {
      const { w: s } = await draw({ family });
      expect(fontOf(textNode(s, TITLES[1])!.props.font)?.size, family).toBe(17);
      uninstallScriptable();
    }
    const long = await draw({ family: "large", param: "next", response: ok(longPayload()) });
    expect(listRows(long.w).length).toBeLessThanOrEqual(7);
  });

  it("week, large: the numbers, the day bars and this week's reading, anchored to the top", async () => {
    const { w } = await draw({ family: "large", param: "week", language: "he" });
    expect(texts(w)).toEqual(expect.arrayContaining(["השבוע", "10.3", "רצף 4 ימים", "לקריאה השבוע", "שבוע 8: פרק 3"]));
    expect(nodes(w).filter((n) => n.type === "stack" && sizeOf(n)?.width === 10)).toHaveLength(7);
    expect(w.children.findIndex(flexible)).toBe(w.children.length - 1);
  });

  it("board: the item on now shows the pill in place of its time; deadlines put course and weight under the title", async () => {
    const { w } = await draw({ family: "extraLarge", param: "board", pad: true, language: "he" });
    expect(texts(rowOf(w, TITLES[1]))).toEqual([TITLES[1], "עכשיו"]);
    expect(texts(rowOf(w, TITLES[2]))).toEqual([TITLES[2], TIMES[2]]);
    const title = textNode(w, "ממ״ן 12")!;
    const column = nodes(w).filter((n) => n.type === "stack" && n.props.layoutVertically && nodes(n).includes(title)).at(-1)!;
    expect(texts(column)).toEqual(["ממ״ן 12", "אלגברה · משקל 4"]);
    expect(lit(w)).toHaveLength(2);
  });

  it("Lock Screen circle, refused key and no cache: no ring, ! on the accessory background", async () => {
    const { w } = await draw({ family: "accessoryCircular", response: { status: 401, body: { error: "unauthorized" } } });
    expect(texts(w)).toEqual(["!"]);
    expect(nodes(w).some((n) => n.type === "image")).toBe(false);
    expect(w.props.addAccessoryWidgetBackground).toBe(true);
    expect(fontOf(textNode(w, "!")!.props.font)?.size).toBe(20);
  });

  it("an English device: today and deadline rows, the board's columns and the day bars run the other way", async () => {
    const he = await draw({ family: "medium", param: "today", language: "he" });
    expect(texts(rowOf(he.w, TITLES[2]))).toEqual([TITLES[2], TIMES[2]]);
    expect(rowOf(he.w, TITLES[2]).children[0].type).toBe("stack");
    uninstallScriptable();
    const en = await draw({ family: "medium", param: "today", language: "en" });
    expect(texts(rowOf(en.w, TITLES[2]))).toEqual([TIMES[2], TITLES[2]]);
    expect(rowOf(en.w, TITLES[2]).children.at(-1)!.type).toBe("stack");
    uninstallScriptable();

    const dl = { he: ["ממ״ן 12", "אלגברה", "משקל 4", "בעוד 9 ימים"], en: ["בעוד 9 ימים", "משקל 4", "אלגברה", "ממ״ן 12"] };
    for (const language of ["he", "en"] as const) {
      const { w } = await draw({ family: "medium", param: "deadlines", language });
      expect(texts(rowOf(w, "ממ״ן 12")), language).toEqual(dl[language]);
      uninstallScriptable();
    }

    const columns = { he: ["היום", "הגשות", "השבוע"], en: ["השבוע", "הגשות", "היום"] };
    const days = { he: LETTERS, en: [...LETTERS].reverse() };
    for (const language of ["he", "en"] as const) {
      const { w } = await draw({ family: "extraLarge", param: "board", pad: true, language });
      const top = nodes(w).find((n) => n.type === "stack" && n.children.filter((c) => c.type === "stack").length === 3 && texts(n).includes("לקריאה השבוע"))!;
      const heads = top.children.filter((c) => c.type === "stack").map((c) => texts(c).find((t) => ["היום", "הגשות", "השבוע"].includes(t)));
      expect(heads, language).toEqual(columns[language]);
      const bars = nodes(w).find((n) => n.type === "stack" && n.children.filter((c) => c.type === "stack" && c.children.some((b) => sizeOf(b)?.width === 10)).length === 7)!;
      expect(texts(bars), language).toEqual(days[language]);
      uninstallScriptable();
    }
  });
});

describe("widget script: final review", () => {
  const SETTINGS = `${ORIGIN}/settings#widgets`;
  const refused = { status: 401, body: { error: "unauthorized" } };

  it("a refused key: the whole widget opens Settings, no row links", async () => {
    for (const [family, param] of [["small", "next"], ["medium", "next"], ["medium", "today"], ["medium", "actions"], ["large", "deadlines"], ["accessoryCircular", "week"], ["accessoryRectangular", "next"]]) {
      for (const files of [cached(NOW - 10 * MIN), undefined]) {
        const { w } = await draw({ family, param, response: refused, files });
        const label = `${param} ${family} ${files ? "cache" : "no cache"}`;
        expect(w.url, label).toBe(SETTINGS);
        expect(urls(w), label).toEqual([SETTINGS]);
        uninstallScriptable();
      }
    }
  });

  it("only Hebrew and Arabic devices count as right-to-left", async () => {
    const order = (w: FakeNode) => rowOf(w, TITLES[1]).children.map((c) => c.type);
    const table: [string, boolean][] = [["he", true], ["he-IL", true], ["ar", true], ["ar-EG", true], ["fa", false], ["ur", false], ["yi", false], ["en", false], ["de-DE", false]];
    for (const [language, rtl] of table) {
      const { w } = await draw({ language });
      expect(order(w), language).toEqual(rtl ? ["stack", "spacer", "text", "spacer"] : ["spacer", "text", "spacer", "stack"]);
      uninstallScriptable();
    }
  });

  it("week, large: five reading rows, four under a note", async () => {
    const p = longPayload();
    expect(p.reading.length).toBeGreaterThan(5);
    const count = (w: FakeNode) => p.reading.filter((r) => textNode(w, r.label)).length;
    const fresh = await draw({ family: "large", param: "week", response: ok(p) });
    expect(count(fresh.w)).toBe(5);
    uninstallScriptable();
    const old = await draw({ family: "large", param: "week", response: "offline", files: { [PAYLOAD_CACHE]: JSON.stringify({ ...p, at: new Date(NOW - 4 * HOUR).toISOString() }) } });
    expect(texts(old.w)).toContain(OLD);
    expect(count(old.w)).toBe(4);
  });
});
