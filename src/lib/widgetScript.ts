/**
 * /widget.js: the drawing code of Unihub's Home Screen and Lock Screen widgets, run by the iOS app Scriptable.
 * The loader the user pastes (widgetLoaderSource) downloads this, caches it, and calls run({ origin, key }).
 * The script asks GET /api/widget (lib/widget.ts payload) and only draws: the server did all planning and wording.
 *
 * Only the API in .superpowers/sdd/2026-12-17-scriptable-widgets/scriptable-api.md is used; tests run this against a
 * strict fake of it (tests/helpers/scriptableFake.ts). The types below describe Scriptable's globals and vanish at build.
 */
import type { WidgetItem, WidgetPayload } from "@/lib/widget";

interface SColor { readonly hex: string }
type SFont = object;
type SSize = object;
interface SAlign { leftAlignText(): void; centerAlignText(): void; rightAlignText(): void }
interface SText extends SAlign { text: string; textColor: SColor; font: SFont; textOpacity: number; lineLimit: number; minimumScaleFactor: number; url: string }
interface SDate extends SAlign {
  date: Date; textColor: SColor; font: SFont; textOpacity: number; lineLimit: number; minimumScaleFactor: number; url: string;
  applyTimeStyle(): void; applyDateStyle(): void; applyRelativeStyle(): void; applyOffsetStyle(): void; applyTimerStyle(): void;
}
interface SSpacer { length: number | null }
interface SContainer {
  backgroundColor: SColor; spacing: number; url: string;
  addText(text: string): SText; addDate(date: Date): SDate; addSpacer(length: number | null): SSpacer; addStack(): SStack;
  setPadding(top: number, leading: number, bottom: number, trailing: number): void;
}
interface SStack extends SContainer {
  size: SSize; cornerRadius: number; borderWidth: number; borderColor: SColor;
  topAlignContent(): void; centerAlignContent(): void; bottomAlignContent(): void; layoutHorizontally(): void; layoutVertically(): void;
}
interface SWidget extends SContainer {
  refreshAfterDate: Date; addAccessoryWidgetBackground: boolean; useDefaultPadding(): void;
  presentSmall(): Promise<void>; presentMedium(): Promise<void>; presentLarge(): Promise<void>; presentExtraLarge(): Promise<void>;
}
interface SRequest { url: string; method: string; headers: Record<string, string>; timeoutInterval: number; readonly response: { statusCode: number }; loadString(): Promise<string> }
interface SFileManager { documentsDirectory(): string; libraryDirectory(): string; joinPath(a: string, b: string): string; fileExists(path: string): boolean; readString(path: string): string; writeString(path: string, content: string): void }

declare const ListWidget: new () => SWidget;
declare const Color: { new (hex: string, alpha?: number): SColor; dynamic(light: SColor, dark: SColor): SColor };
declare const Font: { systemFont(size: number): SFont; mediumSystemFont(size: number): SFont; semiboldSystemFont(size: number): SFont; boldSystemFont(size: number): SFont };
declare const Size: new (width: number, height: number) => SSize;
declare const FileManager: { local(): SFileManager };
declare const config: { widgetFamily: string | null; runsInWidget: boolean };
declare const args: { widgetParameter: string | null };
declare const Script: { setWidget(widget: SWidget): void; complete(): void };
declare const Device: { language(): string; isPad(): boolean };

/** Self-contained: serialized into /widget.js. Uses only its argument and Scriptable's globals. */
export async function widgetRun(cfg: { origin: string; key: string }): Promise<void> {
  type Weight = "regular" | "medium" | "semibold" | "bold";
  type Part = (s: SStack) => SText | SDate | SStack | SSpacer;
  type Ctx = { family: string; lock: boolean; note: string | null };
  type Renderer = (w: SWidget, d: WidgetPayload, ctx: Ctx) => void;

  const MIN = 60000;
  const COPY = {
    now: "עכשיו", next: "הבא", done: "סיימת להיום", empty: "אין תוכנית להיום", old: "הנתונים לא עדכניים",
    refused: "המפתח הוחלף. העתיקו סקריפט חדש מההגדרות", refusedShort: "המפתח הוחלף", offline: "אין חיבור", broken: "משהו השתבש",
  };
  const inWidget = config.runsInWidget;
  let widget: SWidget;
  let family = "small";

  try {
    // ---- settings: which widget, which size, which direction ----
    const words = String(args.widgetParameter || "").toLowerCase().split(/\s+/).filter(Boolean);
    const flip = words.includes("flip");
    const name = words.find((x) => x !== "flip") || "next";
    // Stacks follow the device's layout direction: rows are described in reading order and reversed on a
    // left-to-right device; "flip" in the Parameter inverts that if a device proves the guess wrong.
    const rtl = /^(he|ar|fa|ur|yi)/.test(Device.language());
    const reverse = rtl === flip;
    family = inWidget ? config.widgetFamily || "small" : name === "board" ? (Device.isPad() ? "extraLarge" : "large") : "medium";
    const lock = family.indexOf("accessory") === 0;
    const nowMs = Date.now();

    const dyn = (light: string, dark: string) => Color.dynamic(new Color(light), new Color(dark));
    const P = {
      bg: dyn("#f4f6f9", "#0c1322"), surface: dyn("#ffffff", "#131c2f"), ink: dyn("#16213a", "#e6ebf5"),
      soft: dyn("#535e75", "#a3aec5"), rule: dyn("#e2e7ef", "#232e46"), hi: dyn("#ffe14d", "#ffd92e"), hiInk: new Color("#16213a"),
    };

    // ---- data: fresh, else cached; only a 401 means the key was refused ----
    const fm = FileManager.local();
    const cachePath = fm.joinPath(fm.libraryDirectory(), "unihub-widget.json");
    const isPayload = (x: unknown): x is WidgetPayload => !!x && typeof x === "object" && (x as { v?: unknown }).v === 1;
    const load = async (): Promise<{ data: WidgetPayload | null; note: string | null }> => {
      let status = 0;
      try {
        const req = new (Request as unknown as new (url: string) => SRequest)(cfg.origin + "/api/widget");
        req.headers = { Authorization: "Bearer " + cfg.key };
        req.timeoutInterval = 15;
        const body = await req.loadString();
        status = req.response.statusCode;
        if (status === 200) {
          const fresh: unknown = JSON.parse(body);
          if (isPayload(fresh)) {
            try {
              fm.writeString(cachePath, body);
            } catch {
              // a full disk still draws the fresh data
            }
            return { data: fresh, note: null };
          }
        }
      } catch {
        // offline, timed out, or not JSON: the cache below
      }
      let cached: WidgetPayload | null = null;
      try {
        if (fm.fileExists(cachePath)) {
          const c: unknown = JSON.parse(fm.readString(cachePath));
          if (isPayload(c)) cached = c;
        }
      } catch {
        cached = null;
      }
      if (status === 401) return { data: cached, note: COPY.refused };
      if (!cached) return { data: null, note: COPY.offline };
      const fresh = nowMs - Date.parse(cached.at) <= 3 * 60 * MIN;
      return { data: cached, note: fresh ? null : COPY.old };
    };

    // ---- drawing helpers ----
    const font = (size: number, weight?: Weight) =>
      weight === "bold" ? Font.boldSystemFont(size) : weight === "semibold" ? Font.semiboldSystemFont(size) : weight === "medium" ? Font.mediumSystemFont(size) : Font.systemFont(size);
    /** A horizontal row; parts in reading order (the first is the start of a Hebrew line). */
    const row = (parent: SContainer, parts: Part[]): SStack => {
      const s = parent.addStack();
      s.layoutHorizontally();
      s.centerAlignContent();
      for (const part of reverse ? parts.slice().reverse() : parts) {
        const el = part(s) as Partial<SAlign>;
        if (reverse && typeof el.rightAlignText === "function") el.rightAlignText();
      }
      return s;
    };
    const gap = (length: number | null): Part => (s) => s.addSpacer(length);
    /** One line that hugs the start edge. */
    const line = (parent: SContainer, part: Part) => row(parent, [part, gap(null)]);
    const text = (str: string, size: number, o: { weight?: Weight; color?: SColor; lines?: number } = {}): Part => (s) => {
      const t = s.addText(str);
      t.font = font(size, o.weight);
      if (!lock) t.textColor = o.color || P.ink;
      t.lineLimit = o.lines || 1;
      t.minimumScaleFactor = 0.7;
      return t;
    };
    const timer = (ms: number, size: number): Part => (s) => {
      const d = s.addDate(new Date(ms));
      d.applyTimerStyle();
      d.font = font(size, "semibold");
      if (!lock) d.textColor = P.ink;
      d.lineLimit = 1;
      return d;
    };
    const bar = (hex: string, height: number): Part => (s) => {
      const b = s.addStack();
      b.size = new Size(4, height);
      b.backgroundColor = new Color(hex);
      b.cornerRadius = 2;
      return b;
    };
    const nowPill: Part = (s) => {
      const p = s.addStack();
      p.backgroundColor = P.hi;
      p.cornerRadius = 5;
      p.setPadding(1, 6, 1, 6);
      const t = p.addText(COPY.now);
      t.font = font(11, "bold");
      t.textColor = P.hiInk;
      return p;
    };
    const label = (isNow: boolean): Part => (isNow ? nowPill : text(COPY.next, 12, { weight: "bold", color: P.soft }));

    // ---- what to show ----
    /** The item on now, else the next one, and the items after it; or a calm line. A finished item is never now or next. */
    const nextOf = (d: WidgetPayload): { main: null; calm: string } | { main: WidgetItem; isNow: boolean; after: WidgetItem[] } => {
      if (d.state !== "normal") return { main: null, calm: d.stateLabel || COPY.empty };
      if (!d.items.length) return { main: null, calm: COPY.empty };
      const current = d.items.find((i) => !i.done && i.startMs <= nowMs && nowMs < i.endMs) || null;
      const upcoming = d.items.filter((i) => !i.done && i.startMs > nowMs);
      const main = current || upcoming[0];
      if (!main) return { main: null, calm: COPY.done };
      return { main, isNow: !!current, after: current ? upcoming : upcoming.slice(1) };
    };
    const calmBlock = (w: SWidget, d: WidgetPayload, calm: string) => {
      line(w, text(d.dateLabel, 12, { weight: "semibold", color: P.soft }));
      w.addSpacer(6);
      line(w, text(calm, 16, { weight: "semibold", lines: 2 }));
      w.addSpacer(null);
    };
    const mainBlock = (w: SWidget, main: WidgetItem, isNow: boolean, lines: number) => {
      w.url = main.url;
      line(w, label(isNow));
      w.addSpacer(6);
      row(w, [bar(main.color, 18 * lines), gap(6), text(main.title, 15, { weight: "semibold", lines }), gap(null)]);
      w.addSpacer(3);
      line(w, text(main.time, 12, { color: P.soft }));
      if (!isNow) line(w, timer(main.startMs, 13));
    };

    const nextSmall: Renderer = (w, d) => {
      const n = nextOf(d);
      if (!n.main) return calmBlock(w, d, n.calm);
      mainBlock(w, n.main, n.isNow, 2);
      w.addSpacer(null);
    };
    const nextMedium: Renderer = (w, d) => {
      const n = nextOf(d);
      if (!n.main) return calmBlock(w, d, n.calm);
      mainBlock(w, n.main, n.isNow, 1);
      w.addSpacer(null);
      for (const it of n.after.slice(0, 2)) {
        const r = row(w, [bar(it.color, 14), gap(6), text(it.title, 13, { weight: "medium" }), gap(null), text(it.time, 12, { color: P.soft })]);
        r.url = it.url;
        w.addSpacer(3);
      }
    };
    const nextRect: Renderer = (w, d, ctx) => {
      const n = nextOf(d);
      if (!n.main) {
        line(w, text(n.calm, 14, { weight: "semibold", lines: 2 }));
      } else {
        w.url = n.main.url;
        line(w, text((n.isNow ? COPY.now : COPY.next) + " · " + n.main.time, 12, { weight: "bold" }));
        line(w, text(n.main.title, 14, { weight: "semibold" }));
        if (!ctx.note && !n.isNow) line(w, timer(n.main.startMs, 13));
      }
      if (ctx.note) line(w, text(ctx.note, 11, { lines: 2 }));
    };
    /** One short line: a refused key says only that; old data keeps the item (no room for a second line). */
    const nextInline: Renderer = (w, d, ctx) => {
      const n = nextOf(d);
      if (n.main) w.url = n.main.url;
      w.addText(ctx.note === COPY.refused ? COPY.refusedShort : n.main ? (n.isNow ? COPY.now : COPY.next) + " · " + n.main.title : n.calm);
    };

    /** Parameter → renderer per size. A size a widget does not have falls back to the nearest one it has. */
    const WIDGETS: Record<string, Record<string, Renderer>> = {
      next: { small: nextSmall, medium: nextMedium, accessoryRectangular: nextRect, accessoryInline: nextInline },
    };
    const NEAREST: Record<string, string[]> = {
      small: ["medium", "large"], medium: ["large", "small"], large: ["medium", "extraLarge", "small"], extraLarge: ["large", "medium", "small"],
      accessoryRectangular: ["accessoryInline", "accessoryCircular"], accessoryInline: ["accessoryRectangular", "accessoryCircular"],
      accessoryCircular: ["accessoryInline", "accessoryRectangular"],
    };
    const set = WIDGETS[name] || WIDGETS.next;
    const sizes = [family].concat(NEAREST[family] || []);
    const render = sizes.map((f) => set[f]).find(Boolean) || set[Object.keys(set)[0]];

    // ---- draw ----
    const { data, note } = await load();
    widget = new ListWidget();
    if (!lock) {
      widget.backgroundColor = P.bg;
      widget.setPadding(12, 14, 12, 14);
    }
    const bounds = data && Array.isArray(data.items) ? data.items.flatMap((i) => [i.startMs, i.endMs]).filter((ms) => ms > nowMs) : [];
    widget.refreshAfterDate = new Date(Math.min(nowMs + 15 * MIN, ...bounds));
    if (!data) {
      if (family === "accessoryInline") widget.addText(note === COPY.refused ? COPY.refusedShort : note || COPY.offline);
      else line(widget, text(note || COPY.offline, 13, { weight: "semibold", lines: 3 }));
    } else {
      widget.url = data.links.app;
      render(widget, data, { family, lock, note });
      if (note && !lock) line(widget, text(note, 10, { color: P.soft, lines: 2 }));
    }
  } catch (e) {
    // Never a blank widget: say so, with the message for the owner to report.
    family = "small";
    widget = new ListWidget();
    const t = widget.addText(COPY.broken);
    t.font = Font.semiboldSystemFont(14);
    widget.addSpacer(4);
    const m = widget.addText(String((e && (e as Error).message) || e));
    m.font = Font.systemFont(10);
    m.lineLimit = 4;
  }

  if (inWidget) Script.setWidget(widget);
  else if (family === "extraLarge") await widget.presentExtraLarge();
  else if (family === "large") await widget.presentLarge();
  else if (family === "medium") await widget.presentMedium();
  else await widget.presentSmall();
  Script.complete();
}

/** /widget.js: a Scriptable module whose run is widgetRun. Holds no user data. */
export function widgetScriptSource(): string {
  return "module.exports.run = " + widgetRun.toString() + ";";
}

/** The short script the user pastes into Scriptable: holds origin and key, keeps the newest /widget.js and runs it. */
export function widgetLoaderSource(origin: string, key: string): string {
  return `// Unihub widgets. Holds your private widget key: do not share this script.
// Widget Parameter: next (default), today, deadlines, week, actions, board. Add "flip" if rows run the wrong way.
const ORIGIN = ${JSON.stringify(origin)};
const KEY = ${JSON.stringify(key)};
const NAME = "unihub-widget-code";
const fm = FileManager.local();
const cachePath = fm.joinPath(fm.libraryDirectory(), NAME + ".js");
// The module in some code, or null when it does not evaluate to one with a run function.
const evaluate = (code) => {
  try {
    const m = { exports: {} };
    new Function("module", code)(m);
    if (m.exports && typeof m.exports.run === "function") return m.exports;
  } catch (e) {
    try {
      fm.writeString(fm.joinPath(fm.documentsDirectory(), NAME + ".js"), code);
      const mod = importModule(NAME);
      if (mod && typeof mod.run === "function") return mod;
    } catch (e2) {}
  }
  return null;
};
let mod = null;
try {
  const req = new Request(ORIGIN + "/widget.js");
  req.timeoutInterval = 15;
  const text = await req.loadString();
  if (req.response.statusCode === 200 && text.includes("module.exports")) {
    mod = evaluate(text);
    if (mod) fm.writeString(cachePath, text);
  }
} catch (e) {}
if (!mod) {
  try {
    if (fm.fileExists(cachePath)) mod = evaluate(fm.readString(cachePath));
  } catch (e) {}
}
let ran = false;
if (mod) {
  try {
    await mod.run({ origin: ORIGIN, key: KEY });
    ran = true;
  } catch (e) {}
}
if (!ran) {
  const w = new ListWidget();
  w.addText("אין חיבור");
  Script.setWidget(w);
  Script.complete();
}
`;
}
