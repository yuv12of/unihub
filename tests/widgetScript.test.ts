import { afterEach, describe, expect, it } from "vitest";
import { GET } from "@/app/widget.js/route";
import { widgetLoaderSource, widgetRun, widgetScriptSource } from "@/lib/widgetScript";
import type { WidgetPayload } from "@/lib/widget";
import { HOUR, KEY, MIN, NOW, ORIGIN, TIMES, TITLES, payload } from "./fixtures/widgetPayload";
import { CODE_CACHE, DENIED_GLOBALS, DOCUMENTS, HIDDEN_GLOBALS, PAYLOAD_CACHE, colourOf, fontOf, installScriptable, nodes, texts, uninstallScriptable, urls, type FakeNode, type ScriptableOpts } from "./helpers/scriptableFake";

const REFUSED = "המפתח הוחלף. העתיקו סקריפט חדש מההגדרות";
const OLD = "הנתונים לא עדכניים";
const OFFLINE = "אין חיבור";
const HIGHLIGHT = "#ffe14d";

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
    expect(requests[0].timeoutInterval).toBe(15);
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
    for (const [state, stateLabel] of [["rest", "יום מנוחה"], ["off", "יום קל, בלי תוכנית"]] as const) {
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

  it("fresh code that does not evaluate, and no cache: אין חיבור, no throw", async () => {
    const s = installScriptable({ family: "small", now: NOW, response: ok(), script: { status: 200, body: "module.exports.run = async function ( {" } });
    await runLoader();
    expect(s.files[CODE_CACHE]).toBeUndefined();
    expect(texts(s.widget())).toEqual([OFFLINE]);
    expect(s.completed()).toBe(1);
  });

  it("code without a run function, or a run that rejects: אין חיבור, no throw", async () => {
    for (const body of ["module.exports.go = 1;", "module.exports.run = async () => { throw new Error('boom'); };"]) {
      const s = installScriptable({ family: "small", now: NOW, script: { status: 200, body } });
      await runLoader();
      expect(texts(s.widget())).toEqual([OFFLINE]);
      expect(s.completed()).toBe(1);
      uninstallScriptable();
    }
  });

  it("with neither network nor cache: אין חיבור", async () => {
    const s = installScriptable({ family: "small", now: NOW });
    await runLoader();
    expect(texts(s.widget())).toEqual([OFFLINE]);
    expect(s.completed()).toBe(1);
  });

  it("falls back to importModule when new Function is refused", async () => {
    const s = installScriptable({ family: "small", now: NOW, response: ok(), script: { status: 200, body: widgetScriptSource() } });
    const run = new AsyncFunction(widgetLoaderSource(ORIGIN, KEY));
    const real = globalThis.Function;
    globalThis.Function = function () {
      throw new EvalError("no eval here");
    } as unknown as FunctionConstructor;
    try {
      await run();
    } finally {
      globalThis.Function = real;
    }
    expect(s.files[`${DOCUMENTS}/unihub-widget-code.js`]).toBe(widgetScriptSource());
    expect(texts(s.widget())).toContain(TITLES[1]);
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
