/**
 * The numbered definitions and theorems of a course ("משפט 2.33", "טענה 1.42"), read from the text
 * of the book's own list ("ההגדרות והמשפטים"). Pure and client-safe: the parser, the search, and
 * finding which numbers a handwritten solution cites.
 *
 * The text is what pdf.js gives for a typeset Hebrew page: a heading is a short line with one
 * number and one kind word, in either order, the name in parentheses that often come out reversed:
 *   1.21 משפט
 *   אקסיומה 1.17 )עיקרון האינדוקציה(
 *   ( כלל הצמצום בחיבור ) 1.25 טענה
 *   ( x → ∞ )גבול פונקציה כאשר 4.5 7 הגדרה      (a digit split off the number)
 *   מ סקנה 8.8 / נה טע 1.43                      (the kind word split or shuffled)
 * The statement's own text has its math scrambled, so it is used for searching only; the reader
 * shows the statement as printed (StatementView).
 */

export const KINDS = ["הגדרה", "משפט", "טענה", "למה", "מסקנה", "אקסיומה", "אקסיומות", "סימון"] as const;
export type StatementKind = (typeof KINDS)[number];

export interface ParsedStatement {
  /** "2.33" */
  num: string;
  kind: StatementKind;
  /** "משפט הסנדוויץ'", or "" */
  name: string;
  /** the statement as extracted (scrambled math): for search and as a fallback */
  text: string;
  /** page within the chapter, from 1 */
  page: number;
}

export interface Statement extends ParsedStatement {
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterIdx: number;
}

const sortLetters = (s: string) => [...s].sort().join("");
const KIND_BY_LETTERS = new Map<string, StatementKind>(KINDS.map((k) => [sortLetters(k), k]));

/** "מ סקנה", "נה טע" → the kind; null when the piece is anything but one kind word. */
function kindOf(piece: string): StatementKind | null {
  const s = piece.replace(/\s+/g, "");
  if (!s || /[^א-ת]/.test(s)) return null;
  return KINDS.find((k) => k === s) ?? KIND_BY_LETTERS.get(sortLetters(s)) ?? null;
}

/** The name as written next to the number: parentheses off, the pieces in reading order. */
function cleanName(raw: string, visual: boolean): string {
  const pieces = raw.split(/[()]/).map((p) => p.trim()).filter(Boolean);
  return (visual ? pieces.reverse() : pieces)
    .join(" ")
    .replace(/["״]/g, " ")
    .replace(/^[\s:.\-–־]+|[\s:.\-–־]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const NUM = /(?<![\d.])\d{1,2}(?:\.\d{1,3}){1,2}(?![\d.])/g;

export interface Heading {
  num: string;
  kind: StatementKind;
  name: string;
}

function headingAt(line: string, num: string, at: number, length: number): Heading | null {
  const before = line.slice(0, at).trim();
  const after = line.slice(at + length).trim();
  // "(name) 1.25 טענה": the pieces run left to right as on the page
  const last = kindOf(after);
  if (last && (!before || /[()]/.test(before))) return { num, kind: last, name: cleanName(before, true) };
  // "משפט 2.34 )name(", "הגדרה 6.7 : name"
  const first = kindOf(before);
  if (first && (!after || /[()]/.test(after) || /^:/.test(after))) return { num, kind: first, name: cleanName(after, false) };
  return null;
}

/** The heading a line is, or null. A reference inside a sentence ("ראו משפט 2.53") is not one. */
export function heading(line: string): Heading | null {
  const s = line.replace(/\s+/g, " ").trim();
  if (!s || s.length > 120) return null;
  const hits = [...s.matchAll(NUM)];
  if (hits.length !== 1) return null;
  const m = hits[0];
  const plain = headingAt(s, m[0], m.index, m[0].length);
  if (plain) return plain;
  // "4.5 7 הגדרה": the last digit of the number drifted away
  const split = s.slice(m.index).match(/^(\d{1,2}\.\d) (\d)(?!\d)/);
  return split ? headingAt(s, split[1] + split[2], m.index, split[0].length) : null;
}

const numKey = (num: string) => num.split(".").map(Number);
/** Order of two statement numbers: 2.9 before 2.10 before 3.1. */
export function compareNum(a: string, b: string): number {
  const x = numKey(a);
  const y = numKey(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** The longest run of candidates whose numbers never go down: a stray reference can't break the list. */
function inOrder<T extends { num: string }>(items: T[]): T[] {
  const n = items.length;
  if (n < 2) return items;
  const len = new Array<number>(n).fill(1);
  const prev = new Array<number>(n).fill(-1);
  let best = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++)
      if (compareNum(items[j].num, items[i].num) <= 0 && len[j] + 1 > len[i]) {
        len[i] = len[j] + 1;
        prev[i] = j;
      }
    if (len[i] > len[best]) best = i;
  }
  const out: T[] = [];
  for (let i = best; i >= 0; i = prev[i]) out.unshift(items[i]);
  return out;
}

const WATERMARK = /^File #\d+ belongs to (.+?)\s*-?\s*do not distribute$/i;
const DASHES = /^[_\-\s]{6,}$/;
const NOISE = [
  DASHES, // the dashed line under the owner's name
  /^\d{6,}\s+\S+\.\S+$/, // id and mail address
  /^(?:[A-Z] ){4,}[A-Z]$/, // a code of spaced capitals
  /^\d{1,3}\s+\d{1,2}\s+יחידה$/, // running head: page, unit
  /^\d{1,2}\s+יחידה$/,
  /^הגדרות ומשפטים\s+\d{1,3}$/,
  /^ההגדרות והמשפטים בכרך\s+\S+$/,
];

/**
 * The names stamped on every page of a personal copy: from "File #… belongs to …", and the one or
 * two capitalised words that sit right above the stamp's dashed line (pages without the "File" line).
 */
function ownerWords(text: string): Set<string> {
  const out = new Set<string>();
  const lines = text.split(/\n|\f/).map((l) => l.trim());
  lines.forEach((line, i) => {
    const m = line.match(WATERMARK);
    if (m) for (const w of m[1].split(/\s+/)) if (w.length > 1) out.add(w);
    if (DASHES.test(line)) for (const above of [lines[i - 1], lines[i - 2]]) if (above && /^[A-Z][a-z]+$/.test(above)) out.add(above);
  });
  return out;
}

/** A page's lines without the stamps and running heads. */
function contentLines(page: string, owner: Set<string>): string[] {
  const out: string[] = [];
  for (const raw of page.split("\n")) {
    let line = raw.trim();
    if (!line || WATERMARK.test(line) || owner.has(line) || NOISE.some((r) => r.test(line))) continue;
    // the stamp sometimes lands on the same baseline as a formula: "Yuval lim ( a n ) = …"
    const first = line.split(" ", 1)[0];
    if (owner.has(first)) line = line.slice(first.length).trim();
    if (line) out.push(line);
  }
  return out;
}

/**
 * Every numbered statement in a chapter's text (pages separated by form feeds), in order, each
 * with the page it starts on.
 */
export function parseStatements(text: string): ParsedStatement[] {
  const owner = ownerWords(text);
  const lines: { line: string; page: number }[] = [];
  text.split("\f").forEach((p, i) => {
    for (const line of contentLines(p, owner)) lines.push({ line, page: i + 1 });
  });
  const candidates = lines.map((l, at) => ({ at, h: heading(l.line) })).filter((c): c is { at: number; h: Heading } => !!c.h);
  const heads = inOrder(candidates.map((c) => ({ ...c.h, at: c.at })));
  return heads.map((h, i) => {
    const end = i + 1 < heads.length ? heads[i + 1].at : lines.length;
    return {
      num: h.num,
      kind: h.kind,
      name: h.name,
      page: lines[h.at].page,
      text: lines
        .slice(h.at + 1, end)
        .map((l) => l.line)
        .join("\n")
        .slice(0, 1500),
    };
  });
}

/** A chapter that is the book's own list of definitions and theorems. */
export const isStatementList = (chapterTitle: string) => /ה?הגדרות\s+ו?ה?משפטים/.test(chapterTitle);

// ---------- search ----------

const FINALS: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };

/** Words for matching: no niqqud or punctuation, final letters and doubled ו/י folded. */
export function words(s: string): string[] {
  return s
    .normalize("NFKD")
    .replace(/[֑-ׇ]/g, "")
    .replace(/[ךםןףץ]/g, (c) => FINALS[c])
    .replace(/[^א-תa-zA-Z0-9.]+/g, " ")
    .replace(/וו/g, "ו")
    .replace(/יי/g, "י")
    .toLowerCase()
    .split(" ")
    .filter((w) => w.length > 1);
}

/** The word without one leading particle (ה, ו, ב, ל, כ, מ, ש), so "הגבול" finds "גבול". */
const bare = (w: string) => (w.length > 3 && /^[הובלכמש]/.test(w) ? w.slice(1) : w);
/** The word as written and with one or two particles off ("שהסדרה" → "הסדרה" → "סדרה"). */
const forms = (w: string) => [w, bare(w), bare(bare(w))];
const same = (a: string, b: string) => forms(a).some((x) => forms(b).includes(x));

/** Enough to search by: two characters, or one digit (a whole unit). */
export const isQuery = (q: string) => q.trim().length >= 2 || /^\d$/.test(q.trim());

/**
 * Statements for a query: a number ("2.33", or "2.3" for everything that starts so) or words from
 * the name and the text ("סנדוויץ", "סדרה מונוטונית חסומה"). Best first; every word must appear.
 */
export function searchStatements<S extends ParsedStatement>(list: S[], query: string, limit = 12): S[] {
  const q = query.trim();
  if (!isQuery(q)) return [];
  const num = q.match(/\d{1,2}(?:\.\d{0,3}){0,2}/)?.[0]?.replace(/\.$/, "");
  const terms = words(q.replace(/[\d.]+/g, " ")).filter((w) => !KINDS.some((k) => same(w, words(k)[0])));
  const kinds = KINDS.filter((k) => words(q).some((w) => same(w, words(k)[0])));
  const scored: { s: S; score: number }[] = [];
  for (const s of list) {
    let score = 0;
    if (num) {
      if (s.num === num) score += 100;
      else if (s.num.startsWith(num.includes(".") ? num : num + ".")) score += 20;
      else continue;
    }
    if (kinds.length) {
      if (!kinds.includes(s.kind) && !(kinds.includes("אקסיומה") && s.kind === "אקסיומות")) continue;
      score += 1;
    }
    if (terms.length) {
      const name = words(s.name);
      const text = words(s.text);
      let all = true;
      for (const t of terms) {
        if (name.some((w) => same(w, t))) score += 5;
        else if (text.some((w) => same(w, t))) score += 1;
        else if (name.some((w) => bare(w).startsWith(bare(t))) || text.some((w) => bare(w).startsWith(bare(t)))) score += 0.5;
        else {
          all = false;
          break;
        }
      }
      if (!all) continue;
    }
    if (score > 0) scored.push({ s, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || compareNum(a.s.num, b.s.num))
    .slice(0, limit)
    .map((x) => x.s);
}

// ---------- the numbers a solution cites ----------

/** A check id for a number I added by hand ("cite:2.30") or one the reading got wrong ("citeno:1.37"). */
export const CITE_PREFIX = "cite:";
export const CITE_NO_PREFIX = "citeno:";
export const CITE_KEY = /^cite(no)?:\d{1,2}(\.\d{1,3}){1,2}$/;
export const isStatementNum = (s: string) => /^\d{1,2}(\.\d{1,3}){1,2}$/.test(s);

/** Anything shaped like a statement number in recognised handwriting: "2.30", "2, 30", "1.1.21". */
export const NUMBER_LIKE = /(?<!\d)\d{1,2}(?:[ \t]?[.,][ \t]?\d{1,3})+(?!\d)/g;

/**
 * Statement numbers that appear in the recognised text of a handwritten solution, in order of
 * first appearance. Only numbers the course's list has: handwriting recognition is noisy, and a
 * number is far more likely a citation when it is a real statement. "1.1.21" and "13.18" (a stray stroke read
 * as a digit) count as 1.21 and 3.18.
 */
export function citedNumbers(ocr: string | null | undefined, known: Set<string>): string[] {
  const out: string[] = [];
  const add = (n: string) => !out.includes(n) && out.push(n);
  for (const m of (ocr ?? "").matchAll(NUMBER_LIKE)) {
    const parts = m[0].split(/[ \t]?[.,][ \t]?/);
    const whole = parts.join(".");
    if (known.has(whole)) add(whole);
    else if (parts.length > 2) {
      // a stroke read as "1." before the number: the last pair that is a real statement
      for (let i = parts.length - 2; i >= 0; i--) {
        const pair = `${parts[i]}.${parts[i + 1]}`;
        if (known.has(pair)) {
          add(pair);
          break;
        }
      }
    } else if (parts[0].length === 2 && known.has(`${parts[0][1]}.${parts[1]}`)) add(`${parts[0][1]}.${parts[1]}`); // "13.18": a stroke before 3.18
  }
  return out;
}

/** The citations to show: what the reading found, minus the ones I rejected, plus the ones I added. */
export function citeList(detected: string[], checks: string[]): { num: string; by: "auto" | "me" }[] {
  const pick = (prefix: string) => checks.filter((c) => c.startsWith(prefix)).map((c) => c.slice(prefix.length));
  const no = new Set(pick(CITE_NO_PREFIX));
  const mine = pick(CITE_PREFIX);
  const out: { num: string; by: "auto" | "me" }[] = detected.filter((n) => !no.has(n)).map((num) => ({ num, by: "auto" }));
  for (const num of mine) if (!out.some((x) => x.num === num)) out.push({ num, by: "me" });
  return out.sort((a, b) => compareNum(a.num, b.num));
}

// ---------- finding a statement on its printed page ----------

export interface TextPiece {
  s: string;
  x: number;
  /** baseline, PDF units from the bottom of the page */
  y: number;
  w: number;
  h: number;
}

export interface Row {
  y: number;
  top: number;
  left: number;
  right: number;
  text: string;
}

/**
 * The text of a page as rows, top to bottom, each row's pieces joined the way the stored book text
 * was (Hebrew rows right to left, formula rows left to right), so `heading` reads both alike.
 */
export function rows(pieces: TextPiece[]): Row[] {
  const out: { y: number; parts: TextPiece[] }[] = [];
  for (const p of pieces) {
    if (!p.s.trim()) continue;
    const y = Math.round(p.y);
    let row = out.find((r) => Math.abs(r.y - y) <= 2);
    if (!row) out.push((row = { y, parts: [] }));
    row.parts.push(p);
  }
  return out
    .sort((a, b) => b.y - a.y)
    .map((r) => {
      const heb = r.parts.filter((p) => /[֐-׿]/.test(p.s)).length > r.parts.length / 2;
      const parts = [...r.parts].sort((a, b) => (heb ? b.x - a.x : a.x - b.x));
      return {
        y: r.y,
        top: Math.max(...r.parts.map((p) => p.y + p.h)),
        left: Math.min(...r.parts.map((p) => p.x)),
        right: Math.max(...r.parts.map((p) => p.x + p.w)),
        text: parts
          .map((p) => p.s)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim(),
      };
    });
}

export interface Crop {
  /** PDF units from the bottom of the page */
  top: number;
  bottom: number;
  left: number;
  right: number;
  /** nothing follows it on this page: it may run on to the next one (see `leadCrop`) */
  last: boolean;
}

/** A page's rows without the stamps and running heads. */
const bodyRows = (all: Row[]) => {
  const owner = ownerWords(all.map((r) => r.text).join("\n"));
  return all.filter((r) => !WATERMARK.test(r.text) && !owner.has(r.text) && !NOISE.some((n) => n.test(r.text)));
};
const box = (body: Row[]) => ({ left: Math.min(...body.map((r) => r.left)) - 6, right: Math.max(...body.map((r) => r.right)) + 6 });

/**
 * Where statement `num` is on its page: from its heading down to the next heading, or to the last
 * line of the page when it is the last one there. Null when the heading isn't on this page.
 */
export function cropFor(pieces: TextPiece[], num: string, nth = 0): Crop | null {
  const body = bodyRows(rows(pieces));
  // a number printed twice on a page ("4.50" and its Heine form): the nth of them
  const at = body.map((r, i) => (heading(r.text)?.num === num ? i : -1)).filter((i) => i >= 0)[nth] ?? -1;
  if (at < 0) return null;
  const next = body.findIndex((r, i) => i > at && !!heading(r.text));
  const inside = body.slice(at, next < 0 ? body.length : next);
  const lineH = Math.max(8, inside[0].top - inside[0].y);
  return {
    top: inside[0].top + lineH * 0.5,
    bottom: next < 0 ? inside.at(-1)!.y - lineH * 0.6 : body[next].top + lineH * 0.5,
    ...box(body),
    last: next < 0,
  };
}

/**
 * The top of a page up to its first heading: the end of a statement that began on the page before.
 * Null when the page opens with a heading (or has none of its own text above one).
 */
export function leadCrop(pieces: TextPiece[]): Crop | null {
  const body = bodyRows(rows(pieces));
  const next = body.findIndex((r) => !!heading(r.text));
  if (next <= 0) return null;
  const lineH = Math.max(8, body[0].top - body[0].y);
  return { top: body[0].top + lineH * 0.5, bottom: body[next].top + lineH * 0.5, ...box(body), last: false };
}
