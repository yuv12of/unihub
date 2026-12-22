/**
 * What a Word solution says, for a reader that can't open Word: every paragraph with a number of its
 * own, automatic list numbers and letters written out, equations as plain-text math, tables row by
 * row, and pictures where they stand. Nothing is dropped silently: what can't be read is marked.
 */
import { DOMParser, type Element as XElement, type Node as XNode } from "@xmldom/xmldom";
import { strFromU8, unzipSync } from "fflate";

export type DocxBlock = { text: string } | { image: { mediaType: "image/png" | "image/jpeg" | "image/gif" | "image/webp"; data: string } };
export interface DocxContent {
  blocks: DocxBlock[];
  /** pictures and drawings that couldn't be taken along */
  unread: number;
}
export class BadDocx extends Error {}

const UNREAD = "[ציור או תמונה שאי אפשר לקרוא]";
// past 20 pictures in one request the API takes only small ones
const MAX_IMAGES = 20;
const MAX_IMAGE_BYTES = 3_700_000;
const MAX_XML = 60_000_000;
const MEDIA: Record<string, "image/png" | "image/jpeg" | "image/gif" | "image/webp"> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

const kids = (n: XNode): XElement[] => Array.from(n.childNodes).filter((c) => c.nodeType === 1) as XElement[];
const kid = (n: XNode | undefined, name: string) => (n ? kids(n).find((c) => c.nodeName === name) : undefined);
const val = (n: XElement | undefined, a = "w:val") => n?.getAttribute(a) ?? null;
const off = (n: XElement | undefined) => ["0", "false", "off", "none"].includes(val(n) ?? "");

// ---------- equations (OMML) ----------

/** One name or number, or one bracket that closes at the very end: nothing to add around it. */
function short(s: string): boolean {
  if (/^[\p{L}\p{N}.'′∞∅]*$/u.test(s)) return true;
  if (!/^[([].*[)\]]$/u.test(s)) return false;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if ("([".includes(s[i])) depth++;
    else if (")]".includes(s[i]) && --depth === 0) return i === s.length - 1;
  }
  return false;
}
const wrap = (s: string) => (short(s) ? s : `(${s})`);
const FUNC_LIMIT: Record<string, string> = { "∑": "sum", "∏": "prod", "∫": "int" };

export function mathText(n: XNode): string {
  return kids(n).map(mathNode).join("");
}
const part = (n: XElement, name: string) => {
  const k = kid(n, name);
  return k ? mathText(k).trim() : "";
};
function mathNode(n: XElement): string {
  const pr = (name: string) => kid(kid(n, `${n.nodeName}Pr`), name);
  switch (n.nodeName) {
    case "m:r":
      return kids(n)
        .map((c) => (c.nodeName === "m:t" || c.nodeName === "w:t" ? (c.textContent ?? "") : c.nodeName === "w:br" ? "\n" : c.nodeName === "w:sym" ? symbol(c) : ""))
        .join("");
    case "m:f":
      return `${wrap(part(n, "m:num"))}/${wrap(part(n, "m:den"))}`;
    case "m:sSup":
      return `${wrap(part(n, "m:e"))}^${wrap(part(n, "m:sup"))}`;
    case "m:sSub":
      return `${wrap(part(n, "m:e"))}_${wrap(part(n, "m:sub"))}`;
    case "m:sSubSup":
      return `${wrap(part(n, "m:e"))}_${wrap(part(n, "m:sub"))}^${wrap(part(n, "m:sup"))}`;
    case "m:sPre":
      return `_${wrap(part(n, "m:sub"))}^${wrap(part(n, "m:sup"))}${part(n, "m:e")}`;
    case "m:rad": {
      const deg = part(n, "m:deg");
      return `${deg ? `root[${deg}]` : "sqrt"}(${part(n, "m:e")})`;
    }
    case "m:nary": {
      const c = pr("m:chr");
      const ch = c ? (val(c, "m:val") ?? "") : "∫";
      const sub = part(n, "m:sub");
      const sup = part(n, "m:sup");
      return ` ${FUNC_LIMIT[ch] ?? ch}${sub ? `_(${sub})` : ""}${sup ? `^(${sup})` : ""} ${wrap(part(n, "m:e"))}`;
    }
    case "m:d": {
      const open = pr("m:begChr");
      const close = pr("m:endChr");
      const sep = pr("m:sepChr");
      const inner = kids(n).filter((c) => c.nodeName === "m:e").map((e) => mathText(e).trim());
      return (open ? (val(open, "m:val") ?? "") : "(") + inner.join(sep ? (val(sep, "m:val") ?? "") : "|") + (close ? (val(close, "m:val") ?? "") : ")");
    }
    case "m:m":
      return `[${kids(n).filter((r) => r.nodeName === "m:mr").map((r) => kids(r).map((e) => mathText(e).trim()).join(", ")).join("; ")}]`;
    case "m:eqArr":
      return kids(n).filter((e) => e.nodeName === "m:e").map((e) => mathText(e).trim()).join("\n");
    case "m:func":
      return `${part(n, "m:fName")} ${wrap(part(n, "m:e"))}`;
    case "m:limLow":
      return `${part(n, "m:e")}_(${part(n, "m:lim")})`;
    case "m:limUpp":
      return `${part(n, "m:e")}^(${part(n, "m:lim")})`;
    case "m:acc": {
      const c = pr("m:chr");
      const ch = c ? (val(c, "m:val") ?? "") : "\u0302";
      const name = { "\u0302": "hat", "\u0305": "bar", "\u0304": "bar", "‾": "bar", "¯": "bar", "→": "vec", "^": "hat", "~": "tilde", "\u20d7": "vec", "\u0303": "tilde", "\u0307": "dot" }[ch] ?? "accent";
      return `${name}(${part(n, "m:e")})`;
    }
    case "m:bar":
      return `${val(pr("m:pos"), "m:val") === "top" ? "bar" : "underline"}(${part(n, "m:e")})`;
    case "m:oMathPara":
      return kids(n).filter((e) => e.nodeName === "m:oMath").map((e) => mathText(e).trim()).join("\n");
    default:
      // properties hold no text; anything else (boxes, phantoms, group characters) is read through
      return n.nodeName.endsWith("Pr") ? "" : mathText(n);
  }
}

/** The Symbol font's letters, stored as private codes. */
const SYMBOL = "αβχδεφγηιϕκλμνοπθρστυϖωξψζ";
const SYMBOL_OTHER: Record<number, string> = { 0xa3: "≤", 0xb3: "≥", 0xb9: "≠", 0xa5: "∞", 0xce: "∈", 0xcf: "∉", 0xc8: "∪", 0xc7: "∩", 0xcd: "⊆", 0xcc: "⊂", 0xae: "→", 0xde: "⇒", 0xdb: "⇔", 0x22: "∀", 0x24: "∃", 0xe5: "∑", 0xd6: "√", 0xb1: "±", 0xd7: "⋅", 0xb4: "×", 0xc6: "∅", 0x53: "Σ", 0x51: "Θ", 0x57: "Ω", 0x44: "Δ" };
function symbol(n: XElement): string {
  const code = parseInt(val(n, "w:char") ?? "", 16) & 0xff;
  if (!/^symbol$/i.test(val(n, "w:font") ?? "")) return "[סימן]";
  return SYMBOL_OTHER[code] ?? (code >= 0x61 && code <= 0x7a ? [...SYMBOL][code - 0x61] : "[סימן]");
}

// ---------- automatic numbering ----------

const HEB = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
const TENS = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
function hebrew(n: number): string {
  if (n < 1 || n > 99) return String(n);
  if (n === 15) return "טו";
  if (n === 16) return "טז";
  return TENS[Math.floor(n / 10)] + HEB[n % 10];
}
/** hebrew2 runs through the alphabet: א…ת, not in letter-numbers. */
const alphabet = (n: number) => "אבגדהוזחטיכלמנסעפצקרשת"[(n - 1) % 22].repeat(Math.ceil(n / 22));
const latin = (n: number) => String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));
function roman(n: number): string {
  let out = "";
  for (const [v, s] of [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]] as const)
    for (; n >= v; n -= v) out += s;
  return out;
}
const numberIn = (fmt: string, n: number) =>
  fmt === "hebrew1" ? hebrew(n) : fmt === "hebrew2" ? alphabet(n) : fmt === "lowerLetter" ? latin(n) : fmt === "upperLetter" ? latin(n).toUpperCase() : fmt === "lowerRoman" ? roman(n) : fmt === "upperRoman" ? roman(n).toUpperCase() : fmt === "none" ? "" : String(n);

interface Level {
  fmt: string;
  text: string;
  start: number;
}
type NumRef = { id: string; level: number };

function numberer(numbering: XElement | undefined, styles: XElement | undefined) {
  const levels = (n: XElement) =>
    new Map(kids(n).filter((l) => l.nodeName === "w:lvl").map((l) => [Number(val(l, "w:ilvl")), { fmt: val(kid(l, "w:numFmt")) ?? "decimal", text: val(kid(l, "w:lvlText")) ?? "", start: Number(val(kid(l, "w:start")) ?? 1) }] as [number, Level]));
  const abstract = new Map<string, Map<number, Level>>();
  const nums = new Map<string, { abstract: string; starts: Map<number, number>; own: Map<number, Level> }>();
  for (const n of numbering ? kids(numbering) : []) {
    if (n.nodeName === "w:abstractNum") abstract.set(val(n, "w:abstractNumId") ?? "", levels(n));
    if (n.nodeName === "w:num") {
      const over = kids(n).filter((o) => o.nodeName === "w:lvlOverride");
      nums.set(val(n, "w:numId") ?? "", {
        abstract: val(kid(n, "w:abstractNumId")) ?? "",
        starts: new Map(over.flatMap((o) => (kid(o, "w:startOverride") ? [[Number(val(o, "w:ilvl")), Number(val(kid(o, "w:startOverride")))] as [number, number]] : []))),
        own: new Map(over.flatMap((o) => [...levels(o)])),
      });
    }
  }
  const style = new Map((styles ? kids(styles) : []).filter((s) => s.nodeName === "w:style").map((s) => [val(s, "w:styleId") ?? "", s]));
  const refOf = (numPr: XElement | undefined): Partial<NumRef> => ({ id: val(kid(numPr, "w:numId")) ?? undefined, level: kid(numPr, "w:ilvl") ? Number(val(kid(numPr, "w:ilvl"))) : undefined });
  const fromStyle = (id: string | null, depth = 0): Partial<NumRef> => {
    const s = id ? style.get(id) : undefined;
    if (!s || depth > 10) return {};
    const mine = refOf(kid(kid(s, "w:pPr"), "w:numPr"));
    const base = fromStyle(val(kid(s, "w:basedOn")), depth + 1);
    return { id: mine.id ?? base.id, level: mine.level ?? base.level };
  };
  const counters = new Map<string, number[]>();
  const started = new Set<string>();

  /** "3.", "ב.", "•" for the next paragraph, or "". */
  return (pPr: XElement | undefined): string => {
    const own = refOf(kid(pPr, "w:numPr"));
    const inherited = fromStyle(val(kid(pPr, "w:pStyle")));
    const id = own.id ?? inherited.id;
    const level = own.level ?? inherited.level ?? 0;
    const num = id && id !== "0" ? nums.get(id) : undefined;
    if (!num) return "";
    const of = (l: number) => num.own.get(l) ?? abstract.get(num.abstract)?.get(l);
    const now = counters.get(num.abstract) ?? [];
    counters.set(num.abstract, now);
    // a list that restarts does so the first time it is used
    if (!started.has(id!)) {
      started.add(id!);
      for (const [l, s] of num.starts) now[l] = s - 1;
      if (num.starts.has(0)) now.length = Math.max(...num.starts.keys()) + 1;
    }
    const def = of(level);
    if (!def) return "";
    now[level] = (now[level] ?? def.start - 1) + 1;
    now.length = level + 1;
    if (def.fmt === "bullet") return "•";
    return def.text.replace(/%(\d)/g, (_, d) => {
      const l = Number(d) - 1;
      const f = of(l);
      return numberIn(f?.fmt ?? "decimal", now[l] ?? f?.start ?? 1);
    });
  };
}

// ---------- the document ----------

export function docxContent(bytes: Uint8Array): DocxContent {
  let files: Record<string, Uint8Array>;
  try {
    let total = 0;
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!/^word\/(document|numbering|styles|footnotes|endnotes)\.xml$|^word\/_rels\/document\.xml\.rels$|^word\/media\//.test(f.name)) return false;
        total += f.originalSize;
        if (total > MAX_XML) throw new BadDocx("too big");
        return true;
      },
    });
  } catch (e) {
    throw e instanceof BadDocx ? e : new BadDocx("not a Word file");
  }
  const xml = (name: string): XElement | undefined => {
    if (!files[name]) return undefined;
    try {
      return new DOMParser({ onError: (level, m) => { if (level === "fatalError") throw new BadDocx(m); } }).parseFromString(strFromU8(files[name]), "text/xml").documentElement ?? undefined;
    } catch {
      return undefined;
    }
  };
  const body = kid(xml("word/document.xml"), "w:body");
  if (!body) throw new BadDocx("no document");
  const rels = new Map((kids(xml("word/_rels/document.xml.rels") ?? body) as XElement[]).filter((r) => r.nodeName === "Relationship").map((r) => [r.getAttribute("Id") ?? "", r.getAttribute("Target") ?? ""]));
  const number = numberer(xml("word/numbering.xml"), xml("word/styles.xml"));
  const notes = (file: string, name: string) => new Map((xml(file) ? kids(xml(file)!) : []).filter((n) => n.nodeName === name).map((n) => [val(n, "w:id") ?? "", n]));
  const foot = notes("word/footnotes.xml", "w:footnote");
  const end = notes("word/endnotes.xml", "w:endnote");

  const blocks: DocxBlock[] = [];
  let text = "";
  let images = 0;
  let unread = 0;
  let count = 0;

  /** A picture stands between the text before it and the text after it; its marker says where. */
  const picture = (rel: string | null, pending: DocxBlock[]): string => {
    const target = rel ? rels.get(rel) : undefined;
    const file = target ? files[`word/${target.replace(/^\/?(word\/)?/, "")}`] : undefined;
    const type = target ? MEDIA[target.split(".").pop()!.toLowerCase()] : undefined;
    if (!file || !type || file.length > MAX_IMAGE_BYTES || images >= MAX_IMAGES) {
      unread++;
      return ` ${UNREAD} `;
    }
    images++;
    pending.push({ text: `[תמונה ${images}]` }, { image: { mediaType: type, data: Buffer.from(file).toString("base64") } });
    return ` [תמונה ${images}] `;
  };

  const inline = (n: XNode, pending: DocxBlock[], inNote = false): string => {
    let out = "";
    for (const c of kids(n)) {
      switch (c.nodeName) {
        case "w:r": {
          const pr = kid(c, "w:rPr");
          const vanish = kid(pr, "w:vanish");
          if (vanish && !off(vanish)) break;
          const t = inline(c, pending, inNote);
          const at = val(kid(pr, "w:vertAlign"));
          const mark = at === "superscript" ? "^" : at === "subscript" ? "_" : "";
          if (!mark || !t.trim() || t.includes("[")) out += t;
          // Word splits one exponent over several runs: keep it in one pair of brackets
          else if (out.endsWith(")") && out.lastIndexOf(`${mark}(`) >= 0 && !out.slice(out.lastIndexOf(`${mark}(`) + 2, -1).includes(")")) out = `${out.slice(0, -1)}${t})`;
          else out += `${mark}(${t})`;
          break;
        }
        case "w:t":
          out += c.textContent ?? "";
          break;
        case "w:tab":
          out += "\t";
          break;
        case "w:br":
        case "w:cr":
          out += "\n";
          break;
        case "w:noBreakHyphen":
          out += "-";
          break;
        case "w:sym":
          out += symbol(c);
          break;
        case "m:oMath":
        case "m:oMathPara":
          out += ` ${mathNode(c)} `;
          break;
        case "w:footnoteReference":
        case "w:endnoteReference": {
          const note = (c.nodeName === "w:footnoteReference" ? foot : end).get(val(c, "w:id") ?? "");
          if (note && !inNote) out += ` [הערה: ${kids(note).map((p) => inline(p, pending, true)).join(" ").trim()}] `;
          break;
        }
        case "mc:AlternateContent": {
          // the same thing twice, for new and for old versions of Word
          const pick = kid(c, "mc:Choice") ?? kid(c, "mc:Fallback");
          if (pick) out += inline(pick, pending, inNote);
          break;
        }
        case "w:drawing":
        case "w:pict":
        case "w:object": {
          const pics = [...Array.from(c.getElementsByTagName("a:blip")).map((b) => b.getAttribute("r:embed")), ...Array.from(c.getElementsByTagName("v:imagedata")).map((b) => b.getAttribute("r:id"))];
          const boxes = Array.from(c.getElementsByTagName("w:txbxContent"));
          for (const p of pics) out += picture(p, pending);
          for (const b of boxes) out += ` [תיבת טקסט: ${kids(b).map((p) => inline(p, pending, inNote)).join(" / ").trim()}] `;
          // a plain text box is fully read; shapes next to it (arrows, tree nodes) aren't
          if (!pics.length && (!boxes.length || c.getElementsByTagName("wps:wsp").length > boxes.length)) {
            unread++;
            out += ` ${UNREAD} `;
          }
          break;
        }
        // deleted text in tracked changes, and properties
        case "w:del":
        case "w:moveFrom":
        case "w:pPr":
        case "w:rPr":
        case "w:instrText":
        case "w:delText":
          break;
        default:
          out += inline(c, pending, inNote);
      }
    }
    return out;
  };

  const paragraph = (p: XElement, pending: DocxBlock[]) => {
    const pPr = kid(p, "w:pPr");
    const words = inline(p, pending).replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
    // Word shows no number on an empty line, but it still counts
    const label = number(pPr);
    return words ? (label ? `${label} ${words}` : words) : "";
  };
  const write = (line: string, pending: DocxBlock[]) => {
    if (line) text += `[${++count}] ${line}\n`;
    if (!pending.length) return;
    if (text) blocks.push({ text });
    text = "";
    blocks.push(...pending);
  };
  const cell = (tc: XElement, pending: DocxBlock[]): string =>
    kids(tc)
      .map((x) => (x.nodeName === "w:p" ? paragraph(x, pending) : x.nodeName === "w:tbl" ? kids(x).filter((r) => r.nodeName === "w:tr").map((r) => row(r, pending)).join(" // ") : ""))
      .filter(Boolean)
      .join(" / ");
  const row = (tr: XElement, pending: DocxBlock[]) => kids(tr).filter((c) => c.nodeName === "w:tc").map((c) => cell(c, pending)).join(" | ");
  const walk = (n: XNode) => {
    for (const c of kids(n)) {
      if (c.nodeName === "w:p") {
        const pending: DocxBlock[] = [];
        write(paragraph(c, pending), pending);
      } else if (c.nodeName === "w:tbl") {
        for (const r of kids(c).filter((x) => x.nodeName === "w:tr")) {
          const pending: DocxBlock[] = [];
          const line = row(r, pending);
          write(line.replace(/[|\s]/g, "") ? `טבלה: ${line}` : "", pending);
        }
      } else if (["w:sdt", "w:sdtContent", "w:customXml", "w:ins", "w:smartTag"].includes(c.nodeName)) walk(c);
    }
  };
  walk(body);
  if (text) blocks.push({ text });
  return { blocks, unread };
}
