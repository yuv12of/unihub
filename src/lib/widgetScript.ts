/**
 * /widget.js: the drawing code of Unihub's Home Screen and Lock Screen widgets, run by the iOS app Scriptable.
 * The loader the user pastes (widgetLoaderSource) downloads this, caches it, and calls run({ origin, key, loader }).
 * The script asks GET /api/widget (lib/widget.ts payload) and only draws: the server did all planning and wording.
 *
 * Only the API in docs/scriptable-api.md is used; tests run this against a
 * strict fake of it (tests/helpers/scriptableFake.ts). The types below describe Scriptable's globals and vanish at build.
 */
import type { WidgetDeadline, WidgetExam, WidgetItem, WidgetPayload } from "@/lib/widget";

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
type SImageData = object;
interface SImage { imageSize: SSize; centerAlignImage(): void }
interface SContainer {
  backgroundColor: SColor; spacing: number; url: string;
  addText(text: string): SText; addDate(date: Date): SDate; addImage(image: SImageData): SImage; addSpacer(length: number | null): SSpacer; addStack(): SStack;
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
interface SPoint { readonly x: number; readonly y: number }
interface SRect { readonly width: number }
interface SPath { move(p: SPoint): void; addLines(points: SPoint[]): void }
interface SDrawContext {
  size: SSize; opaque: boolean; respectScreenScale: boolean;
  setLineWidth(width: number): void; setStrokeColor(color: SColor): void; strokeEllipse(rect: SRect): void; addPath(path: SPath): void; strokePath(): void;
  setFont(font: SFont): void; setTextColor(color: SColor): void; setTextAlignedCenter(): void; drawTextInRect(text: string, rect: SRect): void; getImage(): SImageData;
}
interface SFileManager { documentsDirectory(): string; libraryDirectory(): string; joinPath(a: string, b: string): string; fileExists(path: string): boolean; readString(path: string): string; writeString(path: string, content: string): void }

declare const ListWidget: new () => SWidget;
declare const Color: { new (hex: string, alpha?: number): SColor; dynamic(light: SColor, dark: SColor): SColor };
declare const Font: { systemFont(size: number): SFont; mediumSystemFont(size: number): SFont; semiboldSystemFont(size: number): SFont; boldSystemFont(size: number): SFont };
declare const Size: new (width: number, height: number) => SSize;
declare const Point: new (x: number, y: number) => SPoint;
declare const Rect: new (x: number, y: number, width: number, height: number) => SRect;
declare const Path: new () => SPath;
declare const DrawContext: new () => SDrawContext;
declare const FileManager: { local(): SFileManager };
declare const config: { widgetFamily: string | null; runsInWidget: boolean };
declare const args: { widgetParameter: string | null };
declare const Script: { setWidget(widget: SWidget): void; complete(): void };
declare const Device: { language(): string; isPad(): boolean };

/** Self-contained: serialized into /widget.js. Uses only its argument and Scriptable's globals. */
/** cfg.loader: the version of the pasted loader that calls run (1 is the first; older loaders do not pass it). */
export async function widgetRun(cfg: { origin: string; key: string; loader?: number }): Promise<void> {
  type Weight = "regular" | "medium" | "semibold" | "bold";
  type Part = (s: SStack) => SText | SDate | SStack | SSpacer | SImage;
  type Ctx = { family: string; lock: boolean; note: string | null };
  type Renderer = (w: SWidget, d: WidgetPayload, ctx: Ctx) => void;

  const MIN = 60000;
  const COPY = {
    now: "עכשיו", next: "הבא", done: "סיימת להיום", empty: "אין תוכנית להיום", old: "הנתונים לא עדכניים",
    refused: "המפתח הוחלף. העתיקו סקריפט חדש מההגדרות", refusedShort: "המפתח הוחלף", offline: "אין חיבור", broken: "משהו השתבש",
    today: "היום", deadlines: "הגשות", week: "השבוע", streak: "רצף N ימים", noDeadlines: "אין הגשות קרובות", exam: "בחינה",
    reading: "לקריאה השבוע", outOf: "מתוך", hours: "ש׳", tick: "✓", weight: "משקל", moed: "מועד",
    log: "רישום לימוד", add: "הוספה מהירה", focus: "טיימר ריכוז", cards: "כרטיסים",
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
    // Scriptable is localised into two right-to-left languages only, Hebrew and Arabic; elsewhere it runs left to right.
    const rtl = /^(he|ar)\b/.test(Device.language());
    const reverse = rtl === flip;
    family = inWidget ? config.widgetFamily || "small" : name === "board" ? (Device.isPad() ? "extraLarge" : "large") : "medium";
    const lock = family.indexOf("accessory") === 0;
    const nowMs = Date.now();
    // a refused key: the whole widget opens Settings (where a new script is copied), so nothing else may link
    let refused = false;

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
        req.timeoutInterval = 10;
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
    // Type scale: 11 Lock Screen and the smallest meta, 13 meta, 15 row title, 17 emphasised, 20/28/34 heroes.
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
    /** A tap target, unless the key was refused. */
    const link = (el: { url: string }, url: string) => {
      if (!refused) el.url = url;
    };
    /** One line that hugs the start edge. */
    const line = (parent: SContainer, part: Part) => row(parent, [part, gap(null)]);
    const text = (str: string, size: number, o: { weight?: Weight; color?: SColor; lines?: number; dim?: boolean } = {}): Part => (s) => {
      const t = s.addText(str);
      t.font = font(size, o.weight);
      if (!lock) t.textColor = o.color || P.ink;
      if (o.dim) t.textOpacity = 0.45;
      t.lineLimit = o.lines || 1;
      t.minimumScaleFactor = 0.8;
      return t;
    };
    const meta = (str: string, dim?: boolean): Part => text(str, 13, { color: P.soft, dim });
    const timer = (ms: number, size: number): Part => (s) => {
      const d = s.addDate(new Date(ms));
      d.applyTimerStyle();
      d.font = font(size, "semibold");
      if (!lock) d.textColor = P.ink;
      d.lineLimit = 1;
      return d;
    };
    /** A vertical stack filled by fill: a column inside a row. */
    const col = (fill: (c: SStack) => void): Part => (s) => {
      const c = s.addStack();
      c.layoutVertically();
      fill(c);
      return c;
    };
    /** A plain shape of a fixed size. */
    const block = (width: number, height: number, color: SColor, radius: number): Part => (s) => {
      const b = s.addStack();
      b.size = new Size(width, height);
      b.backgroundColor = color;
      b.cornerRadius = radius;
      return b;
    };
    /** The 3-pt course-colour bar at the start of a list row. */
    const bar = (hex: string, height: number): Part => block(3, height, new Color(hex), 1.5);
    /** The one highlight: yellow behind navy text. */
    const pill = (str: string, size: number): Part => (s) => {
      const p = s.addStack();
      p.backgroundColor = P.hi;
      p.cornerRadius = 5;
      p.setPadding(1, 6, 1, 6);
      const t = p.addText(str);
      t.font = font(size, "bold");
      t.textColor = P.hiInk;
      t.lineLimit = 1;
      return p;
    };
    const label = (isNow: boolean): Part => (isNow ? pill(COPY.now, 11) : text(COPY.next, 13, { weight: "bold", color: P.soft }));
    /** A section title, with an optional note beside it and one at the end of its line. */
    const header = (c: SContainer, title: string, beside?: string | null, end?: string | null) => {
      row(c, [text(title, 17, { weight: "bold" }), ...(beside ? [gap(6), meta(beside)] : []), gap(null), ...(end ? [meta(end)] : [])]);
      c.addSpacer(6);
    };
    /** Rows with a fixed gap between them. */
    const rows = <T>(c: SContainer, list: T[], draw: (x: T) => void) =>
      list.forEach((x, i) => {
        if (i) c.addSpacer(6);
        draw(x);
      });
    /** "+N", isolated left to right (U+2066…U+2069, as lib/time does) so a Hebrew line does not draw it as "N+". */
    const more = (n: number) => (n > 0 ? "\u2066+" + n + "\u2069" : null);
    /** Minutes as hours with at most one decimal: 620 → "10.3". */
    const hours = (minutes: number) => String(Math.round(minutes / 6) / 10);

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
    /** At most cap items of the day: from one before the first open item, and how many follow unseen. */
    const windowOf = (items: WidgetItem[], cap: number) => {
      const open = items.findIndex((i) => !i.done && i.endMs > nowMs);
      const anchor = open < 0 ? items.length : open;
      const start = Math.max(0, Math.min(anchor - 1, items.length - cap));
      const shown = items.slice(start, start + cap);
      return { shown, after: items.length - start - shown.length };
    };
    const goalOf = (d: WidgetPayload) => (d.week.goal && d.week.goal > 0 ? d.week.goal : null);
    const streakOf = (d: WidgetPayload) => (d.week.streak >= 2 ? COPY.streak.replace("N", String(d.week.streak)) : null);

    // ---- next ----
    const calmBlock = (w: SWidget, d: WidgetPayload, calm: string) => {
      line(w, text(d.dateLabel, 13, { weight: "semibold", color: P.soft }));
      w.addSpacer(6);
      line(w, text(calm, 17, { weight: "semibold", lines: 2 }));
      w.addSpacer(null);
    };
    /** The hero: the label, then the title at size (17, or 20 on large) in lines lines, then the time and countdown. */
    const mainBlock = (w: SWidget, main: WidgetItem, isNow: boolean, lines: number, size = 17) => {
      link(w, main.url);
      // medium has room for one line less: the time sits beside the label
      row(w, [label(isNow), ...(lines === 1 ? [gap(6), meta(main.time)] : []), gap(null)]);
      w.addSpacer(6);
      // the bar is one line tall: a title that fits one line must not sit beside a bar twice its height
      row(w, [bar(main.color, Math.round(size * 1.2)), gap(6), text(main.title, size, { weight: "semibold", lines }), gap(null)]);
      w.addSpacer(3);
      if (lines > 1) line(w, meta(main.time));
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
        const r = row(w, [bar(it.color, 14), gap(6), text(it.title, 15, { weight: "medium" }), gap(null), meta(it.time)]);
        link(r, it.url);
        w.addSpacer(3);
      }
    };
    /** The main item, then the rest of the day under it: anchored to the top. */
    const nextLarge: Renderer = (w, d) => {
      const n = nextOf(d);
      if (!n.main) return calmBlock(w, d, n.calm);
      mainBlock(w, n.main, n.isNow, 2, 20);
      if (n.after.length) {
        w.addSpacer(16);
        rows(w, n.after.slice(0, 6), (it) => {
          link(row(w, [bar(it.color, 16), gap(6), text(it.title, 15, { weight: "medium" }), gap(null), meta(it.time)]), it.url);
        });
      }
      w.addSpacer(null);
    };
    const nextRect: Renderer = (w, d, ctx) => {
      const n = nextOf(d);
      if (!n.main) {
        line(w, text(n.calm, 15, { weight: "semibold", lines: 2 }));
      } else {
        link(w, n.main.url);
        line(w, text((n.isNow ? COPY.now : COPY.next) + " · " + n.main.time, 11, { weight: "bold" }));
        line(w, text(n.main.title, 15, { weight: "semibold" }));
        if (!ctx.note && !n.isNow) line(w, timer(n.main.startMs, 13));
      }
      if (ctx.note) line(w, text(ctx.note, 11, { lines: 2 }));
    };
    /** One short line: a refused key says only that; old data keeps the item (no room for a second line). */
    const nextInline: Renderer = (w, d, ctx) => {
      const n = nextOf(d);
      if (n.main) link(w, n.main.url);
      w.addText(ctx.note === COPY.refused ? COPY.refusedShort : n.main ? (n.isNow ? COPY.now : COPY.next) + " · " + n.main.title : n.calm);
    };

    // ---- today ----
    /** The day in time order: the item on now carries the pill, done items are ticked and quiet. */
    const todaySection = (c: SContainer, d: WidgetPayload, cap: number, compact?: boolean) => {
      const n = nextOf(d);
      const { shown, after } = d.state === "normal" ? windowOf(d.items, cap) : { shown: [], after: 0 };
      header(c, COPY.today, d.dateLabel, more(after));
      if (!shown.length) return line(c, text(d.state === "normal" ? COPY.empty : d.stateLabel || COPY.empty, 17, { weight: "semibold" }));
      const now = n.main && n.isNow ? n.main : null;
      rows(c, shown, (it) => {
        const r = row(c, [
          bar(it.color, 16), gap(6), ...(it.done ? [meta(COPY.tick), gap(4)] : []), text(it.title, 15, { weight: "medium", dim: it.done }), gap(null),
          // a narrow column (the board) has no room for both: the item on now shows the pill in place of its time
          ...(it === now ? [pill(COPY.now, 11), ...(compact ? [] : [gap(6), meta(it.time)])] : [meta(it.time, it.done)]),
        ]);
        link(r, it.url);
      });
    };
    const todayMedium: Renderer = (w, d, ctx) => {
      todaySection(w, d, ctx.note ? 2 : 3);
      w.addSpacer(null);
    };
    const todayLarge: Renderer = (w, d, ctx) => {
      todaySection(w, d, ctx.note ? 6 : 7);
      w.addSpacer(null);
    };

    // ---- deadlines ----
    const when = (str: string, urgent: boolean): Part => (urgent ? pill(str, 13) : meta(str));
    /** A deadline or an exam as one kind of row: extra is "משקל N" or "מועד X". */
    const deadlineFace = (x: WidgetDeadline) => ({ title: x.label, course: x.course, extra: COPY.weight + " " + x.weight, color: x.color, when: x.when, urgent: x.urgent, url: x.url });
    const examFace = (x: WidgetExam) => ({ title: COPY.exam, course: x.course, extra: COPY.moed + " " + x.moed, color: x.color, when: x.when, urgent: false, url: x.url });
    /** Up to cap deadlines, then up to exams exams. */
    const deadlinesSection = (c: SContainer, d: WidgetPayload, cap: number, exams: number, compact?: boolean) => {
      const ds = d.deadlines.slice(0, cap);
      const ex = d.exams.slice(0, exams);
      header(c, COPY.deadlines, null, more(d.deadlines.length - ds.length));
      if (!ds.length && !ex.length) return line(c, text(COPY.noDeadlines, 15, { weight: "semibold" }));
      const list = [...ds.map(deadlineFace), ...ex.map(examFace)];
      rows(c, list, (x) => {
        // a narrow column (the board): course and weight go under the title, the row keeps only when at its end
        const r = row(c, compact
          ? [bar(x.color, 34), gap(6), col((k) => {
            line(k, text(x.title, 15, { weight: "medium" }));
            line(k, meta(x.course + " · " + x.extra));
          }), gap(8), when(x.when, x.urgent)]
          : [bar(x.color, 16), gap(6), text(x.title, 15, { weight: "medium" }), gap(6), meta(x.course), gap(null), meta(x.extra), gap(8), when(x.when, x.urgent)]);
        link(r, x.url);
      });
    };
    /** The soonest deadline (else the next exam) and how many more deadlines follow. */
    const deadlinesSmall: Renderer = (w, d) => {
      const dl = d.deadlines[0];
      const ex = d.exams[0];
      header(w, COPY.deadlines, null, more(d.deadlines.length - 1));
      const x = dl ? deadlineFace(dl) : ex ? examFace(ex) : null;
      if (!x) {
        line(w, text(COPY.noDeadlines, 15, { weight: "semibold", lines: 2 }));
        return void w.addSpacer(null);
      }
      link(w, x.url);
      w.addSpacer(null);
      row(w, [bar(x.color, 38), gap(8), col((c) => {
        line(c, text(x.title, 17, { weight: "semibold" }));
        line(c, meta(x.course + " · " + x.extra));
      })]);
      w.addSpacer(8);
      line(w, x.urgent ? pill(x.when, 13) : text(x.when, 15, { weight: "semibold" }));
      w.addSpacer(null);
    };
    /** Three rows (two under a note): with an exam ahead the last row is the next exam; exams fill rows deadlines leave. */
    const deadlinesMedium: Renderer = (w, d, ctx) => {
      const rows = ctx.note ? 2 : 3;
      const ds = Math.min(d.deadlines.length, d.exams.length ? rows - 1 : rows);
      deadlinesSection(w, d, ds, rows - ds);
      w.addSpacer(null);
    };
    const deadlinesLarge: Renderer = (w, d, ctx) => {
      deadlinesSection(w, d, ctx.note ? 5 : 6, 2);
      w.addSpacer(null);
    };

    // ---- week ----
    /** Hours done, against the goal when there is one: "מתוך N ש׳" and a bar (rule track, ink fill). */
    const weekNumbers = (c: SContainer, d: WidgetPayload, width: number) => {
      row(c, [text(hours(d.week.done), 28, { weight: "bold" }), gap(4), meta(COPY.hours), gap(null)]);
      const goal = goalOf(d);
      if (!goal) return;
      line(c, meta(COPY.outOf + " " + hours(goal) + " " + COPY.hours));
      c.addSpacer(6);
      const fill = d.week.done > 0 ? Math.max(6, Math.round(width * Math.min(1, d.week.done / goal))) : 0;
      // the track sits in a line of its own so it hugs the start edge (a stack of fixed size would be centred)
      line(c, (s) => {
        const track = row(s, fill ? [block(fill, 6, P.ink, 3), gap(null)] : [gap(null)]);
        track.size = new Size(width, 6);
        track.backgroundColor = P.rule;
        track.cornerRadius = 3;
        return track;
      });
    };
    /** Seven bars, Sunday first; height by minutes, an empty day a 2-pt stub; today in ink. */
    const dayBars = (c: SContainer, d: WidgetPayload, height: number) => {
      const top = Math.max(1, ...d.week.days.map((x) => x.minutes));
      const r = row(c, d.week.days.flatMap((day, i) => [
        ...(i ? [gap(6)] : []),
        col((k) => {
          k.centerAlignContent();
          const h = Math.max(2, Math.round((day.minutes / top) * height));
          block(10, h, day.today ? P.ink : P.soft, Math.min(3, h / 2))(k);
          k.addSpacer(3);
          text(day.letter, 11, { weight: day.today ? "bold" : undefined, color: day.today ? P.ink : P.soft })(k);
        }),
      ]));
      r.bottomAlignContent();
    };
    const weekSmall: Renderer = (w, d, ctx) => {
      link(w, d.links.app);
      header(w, COPY.week);
      weekNumbers(w, d, 100);
      w.addSpacer(null);
      // a note (old data, refused key) needs the last line of a small widget
      const streak = ctx.note ? null : streakOf(d);
      if (streak) line(w, text(streak, 13, { weight: "semibold" }));
    };
    const weekMedium: Renderer = (w, d) => {
      link(w, d.links.app);
      header(w, COPY.week, null, streakOf(d));
      w.addSpacer(null);
      // the numbers column is flexible (its lines end in spacers): it takes the free space, the bars sit at the end
      row(w, [col((c) => weekNumbers(c, d, 110)), gap(12), col((c) => dayBars(c, d, 48))]).bottomAlignContent();
      w.addSpacer(null);
    };
    /** The numbers with taller day bars, then this week's reading: anchored to the top. */
    const weekLarge: Renderer = (w, d, ctx) => {
      link(w, d.links.app);
      header(w, COPY.week, null, streakOf(d));
      w.addSpacer(6);
      row(w, [col((c) => weekNumbers(c, d, 130)), gap(16), col((c) => dayBars(c, d, 80))]).bottomAlignContent();
      if (d.reading.length) {
        w.addSpacer(20);
        // a note takes the last line
        readingSection(w, d, ctx.note ? 4 : 5);
      }
      w.addSpacer(null);
    };
    /** Lock Screen circle: a white ring drawn on a transparent image (iOS tints it), the hours inside; old data at half strength. */
    const weekCircle: Renderer = (w, d, ctx) => {
      w.addAccessoryWidgetBackground = true;
      link(w, d.links.app);
      const S = 60;
      const lw = 6;
      const rad = (S - lw) / 2;
      const dc = new DrawContext();
      dc.size = new Size(S, S);
      dc.opaque = false;
      dc.respectScreenScale = true;
      const strength = ctx.note === COPY.old ? 0.5 : 1;
      dc.setLineWidth(lw);
      dc.setStrokeColor(new Color("#ffffff", 0.3 * strength));
      dc.strokeEllipse(new Rect(lw / 2, lw / 2, S - lw, S - lw));
      const goal = goalOf(d);
      const frac = goal ? Math.min(1, d.week.done / goal) : 0;
      if (frac > 0) {
        // no arc API: a polyline clockwise from the top
        const steps = Math.max(2, Math.ceil(frac * 72));
        const pts = [];
        for (let i = 0; i <= steps; i++) {
          const a = -Math.PI / 2 + 2 * Math.PI * frac * (i / steps);
          pts.push(new Point(S / 2 + rad * Math.cos(a), S / 2 + rad * Math.sin(a)));
        }
        const path = new Path();
        path.move(pts[0]);
        path.addLines(pts.slice(1));
        dc.addPath(path);
        dc.setStrokeColor(new Color("#ffffff", strength));
        dc.strokePath();
      }
      dc.setFont(font(17, "bold"));
      dc.setTextColor(new Color("#ffffff", strength));
      dc.setTextAlignedCenter();
      // a refused key: the ring of the last good data, "!" in the centre
      dc.drawTextInRect(ctx.note === COPY.refused ? "!" : hours(d.week.done), new Rect(0, S / 2 - 11, S, 22));
      const img = w.addImage(dc.getImage());
      img.imageSize = new Size(S, S);
      img.centerAlignImage();
    };

    // ---- actions ----
    /** A tap target: flexible spacers above and below its line make every tile take an equal share of the height. */
    const tile = (title: string, url: string, count?: number): Part => (s) => {
      const box = s.addStack();
      box.layoutVertically();
      box.backgroundColor = P.surface;
      box.cornerRadius = 12;
      box.setPadding(10, 12, 10, 12);
      link(box, url);
      box.addSpacer(null);
      row(box, [text(title, 15, { weight: "semibold" }), gap(null), ...(count ? [text(String(count), 15, { weight: "bold" })] : [])]);
      box.addSpacer(null);
      return box;
    };
    const actionsMedium: Renderer = (w, d) => {
      row(w, [tile(COPY.log, d.links.log), gap(8), tile(COPY.add, d.links.add)]);
      w.addSpacer(8);
      row(w, [tile(COPY.focus, d.links.focus), gap(8), tile(COPY.cards, d.links.study, d.counts.cards)]);
    };
    const actionsSmall: Renderer = (w, d) => {
      link(w, d.links.focus);
      line(w, meta(d.dateLabel));
      w.addSpacer(null);
      line(w, text(COPY.focus, 17, { weight: "bold" }));
      w.addSpacer(null);
    };

    // ---- the iPad board ----
    const readingSection = (c: SContainer, d: WidgetPayload, cap: number) => {
      line(c, text(COPY.reading, 13, { weight: "bold", color: P.soft }));
      c.addSpacer(6);
      rows(c, d.reading.slice(0, cap), (x) => {
        link(row(c, [bar(x.color, 16), gap(6), text(x.label, 15, { weight: "medium" }), gap(null), meta(x.course)]), x.url);
      });
    };
    /** Three columns: today | deadlines and exams | the week and this week's reading. */
    const board: Renderer = (w, d, ctx) => {
      row(w, [
        col((c) => todaySection(c, d, ctx.note ? 7 : 8, true)),
        gap(16),
        col((c) => deadlinesSection(c, d, 4, 2, true)),
        gap(16),
        col((c) => {
          header(c, COPY.week, null, streakOf(d));
          weekNumbers(c, d, 140);
          c.addSpacer(10);
          dayBars(c, d, 32);
          if (!d.reading.length) return;
          c.addSpacer(12);
          readingSection(c, d, 3);
        }),
      ]).topAlignContent();
      w.addSpacer(null);
    };

    /** Parameter → renderer per size. A size a widget does not have falls back to the nearest one it has. */
    const WIDGETS: Record<string, Record<string, Renderer>> = {
      next: { small: nextSmall, medium: nextMedium, large: nextLarge, accessoryRectangular: nextRect, accessoryInline: nextInline },
      today: { medium: todayMedium, large: todayLarge },
      deadlines: { small: deadlinesSmall, medium: deadlinesMedium, large: deadlinesLarge },
      week: { small: weekSmall, medium: weekMedium, large: weekLarge, accessoryCircular: weekCircle },
      actions: { small: actionsSmall, medium: actionsMedium },
      board: { extraLarge: board },
    };
    const NEAREST: Record<string, string[]> = {
      small: ["medium", "large"], medium: ["large", "small"], large: ["medium", "extraLarge", "small"], extraLarge: ["large", "medium", "small"],
      accessoryRectangular: ["accessoryInline", "accessoryCircular"], accessoryInline: ["accessoryRectangular", "accessoryCircular"],
      accessoryCircular: ["accessoryInline", "accessoryRectangular"],
    };
    // Whole widgets that hand a size to another: the board fills only an iPad's extra large, today is too long for
    // small; on the Lock Screen the circle is always the week ring (no title fits it), the other sizes are next.
    let chosen = WIDGETS[name] ? name : "next";
    if (chosen === "board" && family !== "extraLarge") chosen = "today";
    if (chosen === "today" && family === "small") chosen = "next";
    if (family === "accessoryCircular") chosen = "week";
    else if (lock) chosen = "next";
    const set = WIDGETS[chosen];
    const sizes = [family].concat(NEAREST[family] || []);
    const render = sizes.map((f) => set[f]).find(Boolean) || set[Object.keys(set)[0]];

    // ---- draw ----
    const { data, note } = await load();
    refused = note === COPY.refused;
    widget = new ListWidget();
    if (refused) widget.url = cfg.origin + "/settings#widgets";
    if (!lock) {
      widget.backgroundColor = P.bg;
      widget.setPadding(14, 16, 14, 16);
    }
    const bounds = data && Array.isArray(data.items) ? data.items.flatMap((i) => [i.startMs, i.endMs]).filter((ms) => ms > nowMs) : [];
    widget.refreshAfterDate = new Date(Math.min(nowMs + 15 * MIN, ...bounds));
    if (!data) {
      if (family === "accessoryInline") widget.addText(note === COPY.refused ? COPY.refusedShort : note || COPY.offline);
      else if (family === "accessoryCircular" && note === COPY.refused) {
        // as the ring does with a refused key: "!" in the centre, here with no ring to draw
        widget.addAccessoryWidgetBackground = true;
        row(widget, [gap(null), text("!", 20, { weight: "bold" }), gap(null)]);
      } else line(widget, text(note || COPY.offline, 13, { weight: "semibold", lines: 3 }));
    } else {
      link(widget, data.links.app);
      render(widget, data, { family, lock, note });
      if (note && !lock) line(widget, text(note, 11, { color: P.soft, lines: 2 }));
    }
  } catch (e) {
    // Never a blank widget: say so, with the message for the owner to report.
    family = "small";
    widget = new ListWidget();
    const t = widget.addText(COPY.broken);
    t.font = Font.semiboldSystemFont(15);
    widget.addSpacer(4);
    const m = widget.addText(String((e && (e as Error).message) || e));
    m.font = Font.systemFont(11);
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

/**
 * The short script the user pastes into Scriptable: holds origin and key, keeps the newest /widget.js and runs it.
 * It is the one piece a deploy cannot repair, so it says what failed: "אין חיבור" only when /widget.js could not be
 * fetched and no cached code exists; any other failure draws "משהו השתבש" with the error's message.
 */
export function widgetLoaderSource(origin: string, key: string): string {
  return `// Unihub widgets. Holds your private widget key: do not share this script.
// Widget Parameter: next (default), today, deadlines, week, actions, board. Add "flip" if rows run the wrong way.
const ORIGIN = ${JSON.stringify(origin)};
const KEY = ${JSON.stringify(key)};
const LOADER = 1;
const fm = FileManager.local();
const cachePath = fm.joinPath(fm.libraryDirectory(), "unihub-widget-code.js");
// The last failure, and whether it was the network (no answer from /widget.js, or not a 200).
let error = null;
let network = false;
const fail = (e, isNetwork) => {
  error = e;
  network = !!isNetwork;
};
// The module in some code, or null (the reason kept) when it does not evaluate to one with a run function.
const evaluate = (code) => {
  try {
    const m = { exports: {} };
    new Function("module", code)(m);
    if (m.exports && typeof m.exports.run === "function") return m.exports;
    fail(new Error("/widget.js has no run function"));
  } catch (e) {
    fail(e);
  }
  return null;
};
let mod = null;
try {
  const req = new Request(ORIGIN + "/widget.js");
  req.timeoutInterval = 8;
  const text = await req.loadString();
  const status = req.response.statusCode;
  if (status === 200) mod = evaluate(text);
  else fail(new Error("/widget.js answered " + status), true);
  if (mod) {
    try {
      fm.writeString(cachePath, text);
    } catch (e) {
      // the fresh code still runs; the cache is only for the next time offline
    }
  }
} catch (e) {
  fail(e, true);
}
if (!mod) {
  try {
    if (fm.fileExists(cachePath)) mod = evaluate(fm.readString(cachePath));
  } catch (e) {
    fail(e);
  }
}
let ran = false;
if (mod) {
  try {
    await mod.run({ origin: ORIGIN, key: KEY, loader: LOADER });
    ran = true;
  } catch (e) {
    fail(e);
  }
}
if (!ran) {
  const w = new ListWidget();
  const title = w.addText(network ? "אין חיבור" : "משהו השתבש");
  title.font = Font.semiboldSystemFont(15);
  if (!network) {
    w.addSpacer(4);
    const m = w.addText(String((error && error.message) || error));
    m.font = Font.systemFont(11);
    m.lineLimit = 4;
  }
  if (config.runsInWidget) Script.setWidget(w);
  else await w.presentSmall();
  Script.complete();
}
`;
}
