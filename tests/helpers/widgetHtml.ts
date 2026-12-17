/**
 * Pictures of widgets: maps a FakeNode tree recorded by the Scriptable fake to HTML with flexbox at iOS point sizes,
 * modelling the parts of SwiftUI's layout that decide how the widgets read: a stack hugs its content unless it has a
 * size; flexible spacers (and anything holding one) take the free space, shared equally; fixed spacers are fixed gaps;
 * a one-line text truncates with an ellipsis; a timer text takes the full width of its row; the widget lays its
 * children out vertically, centred, and clips what does not fit. Used only by tests/widgetPreview.test.ts.
 */
import { vi } from "vitest";
import { colourOf, fontOf, type FakeNode } from "./scriptableFake";

/** iOS point sizes of each widget family (a typical iPhone; the iPad's extra large). */
export const FAMILY_SIZE: Record<string, { w: number; h: number }> = {
  small: { w: 170, h: 170 }, medium: { w: 364, h: 170 }, large: { w: 364, h: 382 }, extraLarge: { w: 715, h: 345 },
  accessoryRectangular: { w: 160, h: 72 }, accessoryCircular: { w: 72, h: 72 }, accessoryInline: { w: 234, h: 20 },
};

/** What the script drew into one DrawContext image: enough to draw the Lock Screen ring again as SVG. */
interface Drawing { size: number; ellipses: { x: number; y: number; w: number; h: number; colour: string; alpha: number; lw: number }[]; paths: { points: [number, number][]; colour: string; alpha: number; lw: number }[]; texts: { text: string; size: number; alpha: number }[] }
const drawings = new WeakMap<object, Drawing>();

/**
 * Wraps the fake's DrawContext (call after installScriptable) so the images it returns remember what was drawn into
 * them. Every call still goes to the strict fake.
 */
export function recordDrawings() {
  const g = globalThis as unknown as { DrawContext: new () => object; Path: new () => object };
  const pathPoints = new WeakMap<object, [number, number][]>();
  /** A wrapped Path → the fake's own, which the fake's DrawContext checks for. */
  const realOf = new WeakMap<object, object>();
  const pt = (p: unknown): [number, number] => [(p as { x: number }).x, (p as { y: number }).y];
  /** Passes every call on to the strict object, then lets `after` look at it. */
  const tap = (o: object, after: (k: string, x: unknown[], out: unknown) => void, onSet?: (k: string, v: unknown) => void) =>
    new Proxy(o as Record<string, unknown>, {
      get: (t, k) => {
        const real = t[k as string];
        if (typeof k !== "string" || typeof real !== "function") return real;
        return (...x: unknown[]) => {
          const out = (real as (...a: unknown[]) => unknown).apply(t, x.map((v) => (v && typeof v === "object" && realOf.get(v)) || v));
          after(k, x, out);
          return out;
        };
      },
      set: (t, k, v) => {
        t[k as string] = v;
        onSet?.(k as string, v);
        return true;
      },
    });
  vi.stubGlobal("Path", new Proxy(g.Path, {
    construct(t, a) {
      const points: [number, number][] = [];
      const real = Reflect.construct(t, a) as object;
      const p = tap(real, (k, x) => {
        if (k === "move") points.splice(0, points.length, pt(x[0]));
        if (k === "addLines") points.push(...(x[0] as unknown[]).map(pt));
      });
      pathPoints.set(p, points);
      realOf.set(p, real);
      return p;
    },
  }));
  vi.stubGlobal("DrawContext", new Proxy(g.DrawContext, {
    construct(t, a) {
      const d: Drawing = { size: 0, ellipses: [], paths: [], texts: [] };
      let stroke = { colour: "#ffffff", alpha: 1 };
      let lw = 1;
      let font = 17;
      let textAlpha = 1;
      let pending: [number, number][] = [];
      return tap(Reflect.construct(t, a) as object, (k, x, out) => {
        if (k === "setStrokeColor") stroke = { colour: colourOf(x[0])!.light, alpha: (x[0] as { alpha: number }).alpha };
        if (k === "setLineWidth") lw = x[0] as number;
        if (k === "setFont") font = fontOf(x[0])!.size;
        if (k === "setTextColor") textAlpha = (x[0] as { alpha: number }).alpha;
        if (k === "strokeEllipse") {
          const r = x[0] as { x: number; y: number; width: number; height: number };
          d.ellipses.push({ x: r.x, y: r.y, w: r.width, h: r.height, ...stroke, lw });
        }
        if (k === "addPath") pending = pathPoints.get(x[0] as object) ?? [];
        if (k === "strokePath") d.paths.push({ points: pending, ...stroke, lw });
        if (k === "drawTextInRect") d.texts.push({ text: x[0] as string, size: font, alpha: textAlpha });
        if (k === "getImage") drawings.set(out as object, d);
      }, (k, v) => {
        if (k === "size") d.size = (v as { width: number }).width;
      });
    },
  }));
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const WEIGHT: Record<string, number> = { systemFont: 400, regularSystemFont: 400, lightSystemFont: 300, mediumSystemFont: 500, semiboldSystemFont: 600, boldSystemFont: 700, heavySystemFont: 800 };
const sizeOf = (n: FakeNode) => n.props.size as { width: number; height: number } | undefined;
/** Of several calls that set one thing (layout, alignment), the last one made: the fake records calls in order. */
const lastOf = (n: FakeNode, names: string[]) => Object.keys(n.props).filter((k) => names.includes(k)).at(-1);
const vertical = (n: FakeNode) => n.type === "widget" || lastOf(n, ["layoutVertically", "layoutHorizontally"]) === "layoutVertically";

/** Whether a node grows along the width (it holds a flexible spacer in a row, or a timer, or a child that grows). */
function growsH(n: FakeNode): boolean {
  if (n.type === "date") return true;
  if (n.type !== "stack") return false;
  if ((sizeOf(n)?.width ?? 0) > 0) return false;
  return n.children.some((c) => (c.type === "spacer" ? !vertical(n) && c.props.length === null : growsH(c)));
}
function growsV(n: FakeNode): boolean {
  if (n.type !== "stack") return false;
  if ((sizeOf(n)?.height ?? 0) > 0) return false;
  return n.children.some((c) => (c.type === "spacer" ? vertical(n) && c.props.length === null : growsV(c)));
}

function colour(c: unknown, dark: boolean): string | null {
  const x = colourOf(c);
  if (!x) return null;
  const hex = dark ? x.dark : x.light;
  const alpha = (c as { alpha: number }).alpha;
  if (alpha === 1) return hex;
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${alpha})`;
}

function timerText(date: Date, now: number) {
  const s = Math.abs(Math.round((date.getTime() - now) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function ringSvg(d: Drawing | undefined, w: number, h: number) {
  if (!d) return `<svg width="${w}" height="${h}" viewBox="0 0 60 60"><circle cx="30" cy="30" r="27" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="6"/></svg>`;
  const parts = d.ellipses.map((e) => `<ellipse cx="${e.x + e.w / 2}" cy="${e.y + e.h / 2}" rx="${e.w / 2}" ry="${e.h / 2}" fill="none" stroke="${e.colour}" stroke-opacity="${e.alpha}" stroke-width="${e.lw}"/>`);
  for (const p of d.paths) parts.push(`<polyline points="${p.points.map((q) => q.join(",")).join(" ")}" fill="none" stroke="${p.colour}" stroke-opacity="${p.alpha}" stroke-width="${p.lw}" stroke-linecap="round"/>`);
  for (const t of d.texts) parts.push(`<text x="${d.size / 2}" y="${d.size / 2}" text-anchor="middle" dominant-baseline="central" fill="#fff" fill-opacity="${t.alpha}" font-size="${t.size}" font-weight="700">${esc(t.text)}</text>`);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${d.size} ${d.size}">${parts.join("")}</svg>`;
}

/**
 * One widget as HTML. `rtl`: the device's layout direction (a Hebrew device lays rows out right to left).
 * Lock Screen families draw white content with no widget background, as iOS tints them.
 */
export function widgetHtml(node: FakeNode, family: string, dark: boolean, rtl = true): string {
  const lock = family.startsWith("accessory");
  const now = Date.now();
  const box = FAMILY_SIZE[family] ?? FAMILY_SIZE.small;
  const dir = rtl ? "rtl" : "ltr";

  const draw = (n: FakeNode, parent: FakeNode): string => {
    const row = !vertical(parent);
    const css: string[] = [];
    if (n.type === "spacer") {
      const len = n.props.length as number | null;
      // SwiftUI's Spacer keeps the system's minimum spacing (8 pt) between the texts of a row
      css.push(len === null ? `flex:1 1 0;${row ? "min-width:8px" : "min-height:0"}` : `flex:0 0 ${len}px;${row ? `width:${len}px` : `height:${len}px`}`);
      return `<div class="sp" style="${css.join(";")}"></div>`;
    }
    // main axis
    if (row ? growsH(n) : growsV(n)) css.push("flex:1 1 0", row ? "min-width:0" : "min-height:0");
    // SwiftUI gives the shorter texts of a row their full width first and truncates the longest one
    else if (n.type === "text" && row) {
      const longest = Math.max(...parent.children.filter((c) => c.type === "text").map((c) => (c.text ?? "").length));
      css.push(`flex:0 ${(n.text ?? "").length === longest ? 1 : 0.0001} auto`, "min-width:0");
    } else if (n.type === "text") css.push("max-width:100%");
    // a stack that hugs its content (a pill) keeps its width: the row's longest text gives way first
    else css.push("flex:0 0 auto");
    // cross axis
    if (row ? growsV(n) : growsH(n)) css.push("align-self:stretch");

    if (n.type === "text" || n.type === "date") {
      const f = fontOf(n.props.font);
      const size = f?.size ?? 17;
      css.push(`font-size:${size}px`, `font-weight:${WEIGHT[f?.name ?? "systemFont"] ?? 400}`, `line-height:${Math.round(size * 1.2)}px`);
      css.push(`color:${colour(n.props.textColor, dark) ?? (lock || dark ? "#fff" : "#000")}`);
      if (n.props.textOpacity !== undefined) css.push(`opacity:${n.props.textOpacity as number}`);
      const align = n.props.rightAlignText ? "right" : n.props.leftAlignText ? "left" : n.props.centerAlignText ? "center" : "start";
      css.push(`text-align:${align}`);
      // the Lock Screen's inline widget is one line, whatever the text asks
      const lines = family === "accessoryInline" ? 1 : ((n.props.lineLimit as number | undefined) ?? 0);
      if (lines === 1) css.push("white-space:nowrap", "overflow:hidden", "text-overflow:ellipsis");
      else if (lines > 1) css.push("display:-webkit-box", `-webkit-line-clamp:${lines}`, "-webkit-box-orient:vertical", "overflow:hidden");
      const content = n.type === "date" ? timerText(n.props.date as Date, now) : n.text ?? "";
      return `<div class="t" style="${css.join(";")}">${esc(content)}</div>`;
    }
    if (n.type === "image") {
      const s = n.props.imageSize as { width: number; height: number } | undefined;
      const w = s?.width ?? 60;
      const h = s?.height ?? 60;
      return `<div style="${css.join(";")};width:${w}px;height:${h}px">${ringSvg(drawings.get(n.props.image as object), w, h)}</div>`;
    }
    // a stack
    const v = vertical(n);
    css.push("display:flex", `flex-direction:${v ? "column" : "row"}`, `direction:${dir}`);
    const last = lastOf(n, ["topAlignContent", "centerAlignContent", "bottomAlignContent"]);
    const align = last === "centerAlignContent" ? "center" : last === "bottomAlignContent" ? "flex-end" : "flex-start";
    css.push(`align-items:${align}`);
    const sz = sizeOf(n);
    if (sz?.width) css.push(`width:${sz.width}px`, "flex-shrink:0");
    if (sz?.height) css.push(`height:${sz.height}px`);
    if (sz) css.push("overflow:hidden");
    const bg = colour(n.props.backgroundColor, dark);
    if (bg) css.push(`background:${bg}`);
    if (n.props.cornerRadius) css.push(`border-radius:${n.props.cornerRadius as number}px`);
    const pad = n.props.setPadding as number[] | undefined;
    if (pad) css.push(`padding-block:${pad[0]}px ${pad[2]}px`, `padding-inline:${pad[1]}px ${pad[3]}px`);
    if (n.props.spacing) css.push(`gap:${n.props.spacing as number}px`);
    return `<div class="st" style="${css.join(";")}">${n.children.map((c) => draw(c, n)).join("")}</div>`;
  };

  const css = [`width:${box.w}px`, `height:${box.h}px`, "display:flex", "flex-direction:column", "align-items:center", "justify-content:center", "overflow:hidden", `direction:${dir}`, "box-sizing:border-box", "position:relative"];
  const pad = (node.props.setPadding as number[] | undefined) ?? (lock ? [0, 0, 0, 0] : [16, 16, 16, 16]);
  css.push(`padding-block:${pad[0]}px ${pad[2]}px`, `padding-inline:${pad[1]}px ${pad[3]}px`);
  if (lock) {
    if (node.props.addAccessoryWidgetBackground) css.push("background:rgba(255,255,255,.18)", "border-radius:50%");
    else if (family === "accessoryRectangular") css.push("border-radius:12px");
  } else {
    css.push(`background:${colour(node.props.backgroundColor, dark) ?? (dark ? "#000" : "#fff")}`, "border-radius:22px");
  }
  return `<div class="w ${lock ? "lock" : "home"}" style="${css.join(";")}">${node.children.map((c) => draw(c, node)).join("")}</div>`;
}
