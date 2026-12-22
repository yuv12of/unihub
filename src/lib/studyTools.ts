/**
 * Study tools on an assignment: graduated hints and proof review. Pure, client-safe parts.
 * Both are written by the owner's scheduled Claude task (Unihub has no AI key of its own), so the
 * readers here are tolerant: anything malformed is dropped.
 */

/** A sheet part's key: "1", "2א", "3ב(1)". */
export const PART = /^\d{1,2}([א-מ](\(\d\))?)?$/;

/** "3ב(1)" → { q: 3, label: "ב(1)" }; a whole question → label "". */
export function splitPart(part: string): { q: number; label: string } {
  const m = part.match(/^(\d{1,2})(.*)$/);
  return m ? { q: Number(m[1]), label: m[2] } : { q: 0, label: part };
}

/** "שאלה 3 סעיף ב(1)", "שאלה 2". */
export function partTitle(part: string): string {
  const { q, label } = splitPart(part);
  return label ? `שאלה ${q} סעיף ${label}` : `שאלה ${q}`;
}

/** Order of two parts as on the sheet: 1, 2א, 2ב, 2ב(1), 10. */
export function comparePart(a: string, b: string): number {
  const x = splitPart(a);
  const y = splitPart(b);
  return x.q - y.q || x.label.localeCompare(y.label, "he");
}

// ---------- hints ----------

export const HINT_NAMES = ["כיוון", "רמז", "הרעיון המרכזי", "עוד צעד"];

/** The hint texts as stored (jsonb): strings only, trimmed, at most four. */
export function readLevels(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 4);
}

export interface HintPart {
  part: string;
  topic: string | null;
  /** how many hints there are */
  levels: number;
  /** the ones I opened, in order */
  open: string[];
  openedAt: string | null;
}

/** What the browser gets for one part: only the hints already opened. */
export function hintPart(row: { part: string; topic: string | null; levels: unknown; revealed: number | null; revealed_at: string | null }): HintPart {
  const all = readLevels(row.levels);
  const n = Math.max(0, Math.min(all.length, row.revealed ?? 0));
  return { part: row.part, topic: row.topic?.trim() || null, levels: all.length, open: all.slice(0, n), openedAt: n ? row.revealed_at : null };
}

/** Parts of the sheet that ended up without hints. */
export const missingParts = (asked: string[], got: string[]) => asked.filter((p) => !got.includes(p));

export interface HintLogLine {
  n: string;
  part: string;
  topic: string | null;
  opened: number;
  levels: number;
  at: string | null;
}

/** Parts where I needed a hint, the ones that needed the most first: what to go over before the exam. */
export function hintLog(rows: { n: string; part: string; topic: string | null; levels: unknown; revealed: number | null; revealed_at: string | null }[]): HintLogLine[] {
  return rows
    .map((r) => ({ n: r.n, ...hintPart(r) }))
    .filter((r) => r.open.length > 0)
    .map((r) => ({ n: r.n, part: r.part, topic: r.topic, opened: r.open.length, levels: r.levels, at: r.openedAt }))
    .sort((a, b) => b.opened / b.levels - a.opened / a.levels || a.n.localeCompare(b.n) || comparePart(a.part, b.part));
}

// ---------- proof review ----------

export type ReviewTag = "wrong" | "missing" | "gap" | "notation" | "citation" | "slip" | "ok";
export const TAGS: ReviewTag[] = ["wrong", "gap", "citation", "slip", "notation", "missing", "ok"];
export const TAG_LABEL: Record<ReviewTag, string> = {
  wrong: "תוצאה שגויה",
  missing: "לא נענה",
  gap: "פער בנימוק",
  citation: "ציטוט",
  slip: "טעות חישוב",
  notation: "כתיבה וסימון",
  ok: "תקין",
};

export interface ReviewComment {
  id: string;
  part: string | null;
  page: number | null;
  /** the line the comment is about, as I wrote it */
  line: string | null;
  tag: ReviewTag;
  comment: string;
  resolved: boolean;
  /** percent of the part's points it probably costs; null in a review without an estimate */
  lost: number | null;
  /** false: only one of the two looks found it */
  sure: boolean;
}

export interface ProofReview {
  id: string;
  /** the name of the PDF I uploaded for this review */
  file: string;
  status: "pending" | "done" | "failed";
  requestedAt: string;
  doneAt: string | null;
  summary: string | null;
  error: string | null;
  /** my Notability solution changed after the copy this review is about was uploaded */
  stale: boolean;
  comments: ReviewComment[];
}

/** Comments by question part, in sheet order; comments about the whole solution last. */
export function byPart(comments: ReviewComment[]): { part: string | null; comments: ReviewComment[] }[] {
  const groups = new Map<string, ReviewComment[]>();
  for (const c of comments) groups.set(c.part ?? "", [...(groups.get(c.part ?? "") ?? []), c]);
  return [...groups.entries()]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : comparePart(a, b)))
    .map(([part, list]) => ({ part: part || null, comments: list }));
}

/** "3 הערות פתוחות", "הכול טופל", "אין הערות". Things marked "ok" aren't counted as open. */
export function reviewLine(comments: ReviewComment[]): string {
  const real = comments.filter((c) => c.tag !== "ok");
  if (!real.length) return "אין הערות";
  const open = real.filter((c) => !c.resolved).length;
  return open === 0 ? "הכול טופל" : open === 1 ? "הערה אחת פתוחה" : `${open} הערות פתוחות`;
}
