/**
 * Pictures of every widget, for the eye: with WIDGET_PREVIEW=<out dir> set, writes index.html (every Parameter × size
 * for the normal fixture, light and dark, Hebrew and English device, and a sheet of states) plus smaller sheet-*.html
 * pages and sheets.json (each sheet's CSS size) for headless Chrome to photograph. Skipped without the variable.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { widgetRun } from "@/lib/widgetScript";
import type { WidgetPayload } from "@/lib/widget";
import { HOUR, KEY, MIN, NOW, ORIGIN, emptyPayload, longPayload, payload } from "./fixtures/widgetPayload";
import { PAYLOAD_CACHE, installScriptable, uninstallScriptable, type ScriptableOpts } from "./helpers/scriptableFake";
import { FAMILY_SIZE, recordDrawings, widgetHtml } from "./helpers/widgetHtml";

const OUT = process.env.WIDGET_PREVIEW;
const PARAMS = ["next", "today", "deadlines", "week", "actions", "board"];
const HOME = ["small", "medium", "large", "extraLarge"];
const LOCK = ["accessoryRectangular", "accessoryCircular", "accessoryInline"];
const FONT = resolve("node_modules/@fontsource-variable/heebo/files");

interface Cell { label: string; html: string; w: number; h: number; dark: boolean }
interface Shot { family: string; param?: string; language: "he" | "en"; response?: ScriptableOpts["response"]; files?: Record<string, string> }

/** Draws one widget under the fake and returns its picture in light and dark. */
async function shoot(s: Shot): Promise<{ light: string; dark: string }> {
  const session = installScriptable({ family: s.family, param: s.param, language: s.language, pad: s.family === "extraLarge", now: NOW, response: s.response ?? { status: 200, body: payload() }, files: s.files });
  recordDrawings();
  try {
    await widgetRun({ origin: ORIGIN, key: KEY });
    const w = session.widget();
    const rtl = s.language === "he";
    return { light: widgetHtml(w, s.family, false, rtl), dark: widgetHtml(w, s.family, true, rtl) };
  } finally {
    uninstallScriptable();
  }
}

const LABEL = 18;
const GAP = 14;
const cellHtml = (c: Cell) =>
  `<figure style="margin:0;width:${c.w}px"><figcaption>${c.label}</figcaption><div class="${c.dark ? "wall-dark" : "wall"}">${c.html}</div></figure>`;
/** A sheet: rows of cells, laid out left to right with fixed gaps, and its size for the screenshot. */
function sheet(title: string, rows: Cell[][]) {
  const width = Math.max(...rows.map((r) => r.reduce((a, c) => a + c.w + 2 * 6, 0) + GAP * (r.length - 1))) + 2 * GAP;
  const height = rows.reduce((a, r) => a + Math.max(...r.map((c) => c.h + 2 * 6)) + LABEL + GAP, 0) + GAP + 26;
  const body = `<h1>${title}</h1>` + rows.map((r) => `<div class="row">${r.map(cellHtml).join("")}</div>`).join("");
  return { body, width, height };
}
const page = (body: string) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:"Heebo";src:url("file://${FONT}/heebo-hebrew-wght-normal.woff2") format("woff2");font-weight:100 900;unicode-range:U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F}
@font-face{font-family:"Heebo";src:url("file://${FONT}/heebo-latin-wght-normal.woff2") format("woff2");font-weight:100 900}
body{margin:0;padding:${GAP}px;background:#c9ced8;font-family:"Heebo",-apple-system,"SF Pro Text",system-ui,sans-serif}
h1{font:600 13px/20px system-ui,sans-serif;margin:0 0 6px;color:#222;direction:ltr}
.row{display:flex;gap:${GAP}px;margin-bottom:${GAP}px;direction:ltr;align-items:flex-start}
figcaption{font:11px/${LABEL}px system-ui,sans-serif;color:#333;direction:ltr;white-space:nowrap;overflow:hidden}
.wall,.wall-dark{padding:6px;border-radius:28px;display:inline-block}
.wall{background:#9aa6bb}.wall-dark{background:#1d2230}
.lock{background-color:transparent}
.wall:has(.lock),.wall-dark:has(.lock){background:linear-gradient(160deg,#4a5366,#2d3340);border-radius:14px}
</style></head><body>${body}</body></html>`;

/** Payloads and failures of the states sheet. */
const STATES: { name: string; response?: ScriptableOpts["response"]; files?: Record<string, string> }[] = (() => {
  const ok = (body: WidgetPayload) => ({ status: 200, body });
  const cached = (atMs: number) => ({ [PAYLOAD_CACHE]: JSON.stringify({ ...payload(), at: new Date(atMs).toISOString() }) });
  const done = payload();
  done.items = done.items.map((i) => ({ ...i, done: true }));
  return [
    { name: "empty", response: ok(emptyPayload()) },
    { name: "long", response: ok(longPayload()) },
    { name: "rest day", response: ok({ ...payload(), state: "rest", stateLabel: "יום מנוחה", items: [] }) },
    { name: "manual day off", response: ok({ ...payload(), state: "off", stateLabel: "יום מנוחה", items: [] }) },
    { name: "refused key over cache", response: { status: 401, body: { error: "unauthorized" } }, files: cached(NOW - 10 * MIN) },
    { name: "refused key, no cache", response: { status: 401, body: { error: "unauthorized" } } },
    { name: "old data", response: "offline", files: cached(NOW - 4 * HOUR) },
    { name: "no data", response: "offline" },
    { name: "all done", response: ok(done) },
  ];
})();
/** The widgets each state is shown on. */
const STATE_WIDGETS: [string, string][] = [["next", "small"], ["next", "medium"], ["today", "medium"], ["deadlines", "medium"], ["week", "small"], ["actions", "medium"], ["next", "accessoryRectangular"], ["week", "accessoryCircular"], ["next", "accessoryInline"]];

describe.skipIf(!OUT)("widget pictures", () => {
  it("writes the preview pages", async () => {
    const out = OUT!;
    mkdirSync(out, { recursive: true });
    const sheets: Record<string, { width: number; height: number }> = {};
    const all: string[] = [];
    const save = (name: string, s: { body: string; width: number; height: number }) => {
      writeFileSync(join(out, `sheet-${name}.html`), page(s.body));
      sheets[name] = { width: s.width, height: s.height };
      all.push(s.body);
    };
    const cell = (label: string, family: string, html: string, dark: boolean): Cell => ({ label, html, dark, w: FAMILY_SIZE[family].w, h: FAMILY_SIZE[family].h });

    // every Parameter: small, medium and large light | dark, then the Lock Screen sizes; one sheet per device language
    for (const param of PARAMS) {
      for (const language of ["he", "en"] as const) {
        const pic: Record<string, { light: string; dark: string }> = {};
        for (const family of [...HOME, ...LOCK]) pic[family] = await shoot({ family, param, language });
        const both = (f: string) => [cell(`${f} light`, f, pic[f].light, false), cell(`${f} dark`, f, pic[f].dark, true)];
        save(`${param}-${language}`, sheet(`${param} · ${language} device`, [
          [...both("small"), ...LOCK.slice(0, 2).map((f) => cell(f.replace("accessory", "lock "), f, pic[f].light, true))],
          both("medium"),
          both("large"),
          [cell("lock Inline", "accessoryInline", pic.accessoryInline.light, true)],
        ]));
        save(`${param}-${language}-xl`, sheet(`${param} · ${language} device · iPad extra large`, [[cell("extraLarge light", "extraLarge", pic.extraLarge.light, false)], [cell("extraLarge dark", "extraLarge", pic.extraLarge.dark, true)]]));
      }
    }

    // the states, on a Hebrew device, two states a sheet
    const at = (pics: { param: string; family: string; pic: { light: string } }[], state: string, param: string, family: string) => {
      const p = pics.find((x) => x.param === param && x.family === family)!;
      return cell(family.startsWith("accessory") ? `${state} · ${family.replace("accessory", "lock ")}` : `${state} · ${param} ${family}`, family, p.pic.light, family.startsWith("accessory"));
    };
    for (let i = 0; i < STATES.length; i += 2) {
      const rows: Cell[][] = [];
      for (const st of STATES.slice(i, i + 2)) {
        const pics: { param: string; family: string; pic: { light: string; dark: string } }[] = [];
        for (const [param, family] of STATE_WIDGETS) pics.push({ param, family, pic: await shoot({ family, param, language: "he", response: st.response, files: st.files }) });
        const c = (param: string, family: string) => at(pics, st.name, param, family);
        rows.push([c("next", "small"), c("next", "medium"), c("next", "accessoryInline")]);
        rows.push([c("today", "medium"), c("deadlines", "medium")]);
        rows.push([c("week", "small"), c("actions", "medium"), c("next", "accessoryRectangular"), c("week", "accessoryCircular")]);
      }
      save(`states-${i / 2 + 1}`, sheet(`states (Hebrew device, light): ${STATES.slice(i, i + 2).map((s) => s.name).join(", ")}`, rows));
    }

    // three compact contact sheets for the owner (Hebrew device), photographed about 1400 px wide: owner-*.png
    const he = async (param: string, family: string) => shoot({ family, param, language: "he" });
    const name = (param: string, family: string) => `${param} · ${family.replace("accessory", "lock ")}`;
    const pairs = async (dark: boolean) => {
      const rows: Cell[][] = [];
      for (let i = 0; i < PARAMS.length; i += 2) {
        const row: Cell[] = [];
        for (const param of PARAMS.slice(i, i + 2)) {
          for (const family of ["small", "medium"]) {
            const pic = await he(param, family);
            row.push(cell(name(param, family), family, dark ? pic.dark : pic.light, dark));
          }
        }
        rows.push(row);
      }
      return rows;
    };
    save("owner-1-iphone-light", sheet("Unihub widgets · iPhone, Hebrew, light", await pairs(false)));
    const lockRow: Cell[] = [];
    for (const [param, family] of [["next", "accessoryRectangular"], ["week", "accessoryCircular"], ["next", "accessoryInline"]]) {
      lockRow.push(cell(name(param, family), family, (await he(param, family)).light, true));
    }
    save("owner-2-iphone-dark-lock", sheet("Unihub widgets · iPhone, Hebrew, dark, and the Lock Screen", [...(await pairs(true)), lockRow]));
    const large: Cell[] = [];
    for (const param of ["today", "deadlines", "week"]) large.push(cell(name(param, "large"), "large", (await he(param, "large")).light, false));
    const board = await he("board", "extraLarge");
    save("owner-3-large-ipad", sheet("Unihub widgets · large (iPhone) and the iPad board, Hebrew", [large, [cell("board · extraLarge light", "extraLarge", board.light, false), cell("board · extraLarge dark", "extraLarge", board.dark, true)]]));

    writeFileSync(join(out, "index.html"), page(all.join("<hr>")));
    writeFileSync(join(out, "sheets.json"), JSON.stringify(sheets, null, 2));
  }, 120_000);
});
