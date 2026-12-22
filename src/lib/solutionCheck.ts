/**
 * Solution check: joining two looks at my solution, and the grade range. Pure and client-safe.
 * Claude judges each part; everything that is arithmetic happens here.
 */
import { PART, comparePart, splitPart } from "@/lib/studyTools";

/** What the check can read. Old .doc files, archives and photos aren't. */
export const CHECKABLE = /\.(pdf|docx)$/i;

export type ProblemKind = "wrong" | "gap" | "citation" | "slip" | "notation";
export interface Problem {
  page: number | null;
  /** my line, as I wrote it */
  line: string | null;
  kind: ProblemKind;
  /** percent of the part's points it probably costs */
  lost: number;
  comment: string;
}
/** One look at one part. */
export interface Look {
  part: string;
  verdict: "right" | "problem" | "missing" | "unclear";
  /** the part's own points when the sheet prints them */
  printed: number | null;
  problems: Problem[];
}

/** look: only one of the two looks found something, so it's "worth a look", not a mistake */
export type PartState = "right" | "problem" | "look" | "missing" | "unclear";
export interface PartResult {
  part: string;
  state: PartState;
  /** percent of the part's points likely lost: at best, at worst */
  low: number;
  high: number;
  printed: number | null;
}
export interface SheetPoints {
  part: string;
  /** the printed points of its question */
  points: number | null;
}

export const STATE_LABEL: Record<PartState, string> = { right: "נראה נכון", problem: "יש בעיה", look: "כדאי לבדוק", missing: "לא נענה", unclear: "לא הצלחתי לבדוק" };
const STATES = Object.keys(STATE_LABEL);
const KINDS: ProblemKind[] = ["wrong", "gap", "citation", "slip", "notation"];
const MAX_PROBLEMS = 4;

const pct = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v))) : 0);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** What can be used of Claude's answer, for the parts that were asked about (any part when the list is empty). */
export function cleanLooks(raw: unknown, parts: string[]): Look[] {
  const list = (raw as { parts?: unknown } | null)?.parts;
  if (!Array.isArray(list)) return [];
  const out = new Map<string, Look>();
  for (const x of list as (Record<string, unknown> | null)[]) {
    const part = text(x?.part, 12);
    if (!(parts.length ? parts.includes(part) : PART.test(part)) || out.has(part)) continue;
    const verdict = x!.verdict as Look["verdict"];
    if (!["right", "problem", "missing", "unclear"].includes(verdict)) continue;
    const problems = (Array.isArray(x!.problems) ? (x!.problems as (Record<string, unknown> | null)[]) : [])
      .filter((p) => !!p && KINDS.includes(p.kind as ProblemKind) && !!text(p.comment, 600))
      .slice(0, MAX_PROBLEMS)
      .map((p) => ({
        page: Number.isInteger(p!.page) && (p!.page as number) >= 1 && (p!.page as number) <= 5000 ? (p!.page as number) : null,
        line: text(p!.line, 300) || null,
        kind: p!.kind as ProblemKind,
        lost: pct(p!.lost),
        comment: text(p!.comment, 600),
      }));
    const printed = typeof x!.points === "number" && x!.points > 0 && x!.points <= 100 ? x!.points : null;
    // "a problem" that isn't named can't be shown or fixed
    out.set(part, { part, verdict: verdict === "problem" && !problems.length ? "unclear" : verdict, printed, problems: verdict === "problem" ? problems : [] });
  }
  return [...out.values()];
}

export type Found = Problem & { part: string; sure: boolean };
const lostBy = (l: Look) => (l.verdict === "missing" ? 100 : Math.min(100, l.problems.reduce((s, p) => s + p.lost, 0)));
/** The two looks point at the same place, or one of them couldn't say where. */
const samePlace = (a: Problem, b: Problem, near: number) => a.page == null || b.page == null || Math.abs(a.page - b.page) <= near;

/**
 * Joins the first look with the second one. A mistake counts only when both looks, made separately,
 * found one in the same place (`near`: how many pages, or paragraphs of a Word file, apart); otherwise it is "worth a look": it costs nothing at best.
 */
export function joinLooks(parts: string[], first: Look[], second: Look[], near = 1): { results: PartResult[]; found: Found[] } {
  const a = new Map(first.map((l) => [l.part, l]));
  const b = new Map(second.map((l) => [l.part, l]));
  const keys = [...new Set([...parts, ...a.keys()])].sort(comparePart);
  const results: PartResult[] = [];
  const found: Found[] = [];
  for (const part of keys) {
    const x = a.get(part);
    const y = b.get(part);
    const one = x ?? y;
    const add = (state: PartState, low: number, high: number) => results.push({ part, state, low, high, printed: one?.printed ?? null });
    if (!one || one.verdict === "unclear") {
      add("unclear", 0, 100);
      continue;
    }
    if (one.verdict === "right") {
      add("right", 0, 0);
      continue;
    }
    if (one.verdict === "missing" && y?.verdict === "missing" && x) {
      add("missing", 100, 100);
      continue;
    }
    const both = !!x && y?.verdict === "problem" && x.verdict === "problem";
    const sure = both ? x.problems.map((p) => y.problems.some((q) => samePlace(p, q, near))) : one.problems.map(() => false);
    if (sure.some(Boolean)) {
      const mine = lostBy(x!);
      const theirs = lostBy(y!);
      add("problem", Math.min(mine, theirs), Math.max(mine, theirs));
    } else add("look", 0, Math.max(lostBy(one), y ? lostBy(y) : 0));
    // a part one look found empty and the other judged: what the other one found is still worth showing
    const shown = one.verdict === "missing" ? (y?.problems ?? []) : one.problems;
    shown.forEach((p, i) => found.push({ ...p, part, sure: one.verdict === "missing" ? false : sure[i] }));
  }
  return { results, found };
}

/** Which parts need the second look: everything that would cost points, and what the first one skipped. */
export const needSecondLook = (parts: string[], first: Look[]): string[] => {
  const by = new Map(first.map((l) => [l.part, l]));
  return [...new Set([...parts, ...by.keys()])].filter((p) => {
    const v = by.get(p)?.verdict;
    return v === undefined || v === "problem" || v === "missing";
  });
};

/** Each part's share of the grade (they add up to 100), and whether it's a guess because no points are printed. */
export function weights(results: Pick<PartResult, "part" | "printed">[], sheet: SheetPoints[]): { of: Map<string, number>; rough: boolean } {
  const points = new Map(sheet.map((s) => [splitPart(s.part).q, s.points]));
  const groups = new Map<number, typeof results>();
  for (const r of results) groups.set(splitPart(r.part).q, [...(groups.get(splitPart(r.part).q) ?? []), r]);
  const of = new Map<string, number>();
  let rough = false;
  for (const [q, list] of groups) {
    const total = points.get(q) ?? null;
    const printed = list.map((r) => r.printed);
    const all = printed.every((p) => p != null);
    const sum = printed.reduce<number>((s, p) => s + (p ?? 0), 0);
    if (all && (total == null || Math.abs(sum - total) < 0.6)) list.forEach((r) => of.set(r.part, r.printed!));
    else if (total) list.forEach((r) => of.set(r.part, total / list.length));
    else rough = true;
  }
  if (rough) for (const r of results) of.set(r.part, 1);
  const sum = [...of.values()].reduce((s, x) => s + x, 0);
  for (const [k, v] of of) of.set(k, sum ? (v / sum) * 100 : 0);
  return { of, rough };
}

export interface Estimate {
  low: number;
  high: number;
  /** no points on the sheet: every part counted the same */
  rough: boolean;
}
/** Two graders rarely agree to the point, so a range is never narrower than this. */
const MIN_WIDTH = 6;

/** The grade range. Null when most of the solution couldn't be checked: a range that wide says nothing. */
export function estimate(results: PartResult[], sheet: SheetPoints[]): Estimate | null {
  if (!results.length) return null;
  const { of, rough } = weights(results, sheet);
  const share = (f: (r: PartResult) => number) => results.reduce((s, r) => s + (of.get(r.part) ?? 0) * (f(r) / 100), 0);
  if (share((r) => (r.state === "unclear" ? 100 : 0)) > 50) return null;
  const high = Math.round(100 - share((r) => r.low));
  const low = Math.round(100 - share((r) => r.high));
  return { low: Math.max(0, Math.min(low, high - MIN_WIDTH)), high: Math.max(high, Math.min(MIN_WIDTH, 100)), rough };
}

/** Points of the whole assignment that a finding puts at stake. */
export const atStake = (weight: number | undefined, lost: number | null) => Math.round(((weight ?? 0) * (lost ?? 0)) / 10) / 10;

export interface Rounds {
  fixed: string[];
  open: string[];
  fresh: string[];
}
/** What changed since the last check, by part. Null when there's nothing to compare. */
export function compareRounds(before: PartResult[], now: PartResult[]): Rounds | null {
  if (!before.length || !now.length) return null;
  const bad = (r: PartResult | undefined) => r?.state === "problem" || r?.state === "missing";
  const was = new Map(before.map((r) => [r.part, r]));
  return {
    fixed: now.filter((r) => r.state === "right" && bad(was.get(r.part))).map((r) => r.part),
    open: now.filter((r) => bad(r) && bad(was.get(r.part))).map((r) => r.part),
    fresh: now.filter((r) => bad(r) && was.has(r.part) && !bad(was.get(r.part))).map((r) => r.part),
  };
}

/** Results as stored (written by the site or by the scheduled task): anything malformed is dropped. */
export function readResults(v: unknown): PartResult[] {
  if (!Array.isArray(v)) return [];
  return (v as (Partial<PartResult> | null)[])
    .filter((r) => !!r && typeof r.part === "string" && PART.test(r.part) && STATES.includes(r.state as string))
    .map((r) => {
      const low = pct(r!.low);
      return { part: r!.part!, state: r!.state!, low, high: Math.max(low, pct(r!.high)), printed: typeof r!.printed === "number" && r!.printed > 0 ? r!.printed : null };
    })
    .sort((x, y) => comparePart(x.part, y.part));
}
export const readSheetParts = (v: unknown): SheetPoints[] =>
  (Array.isArray(v) ? (v as (Partial<SheetPoints> | null)[]) : [])
    .filter((x) => !!x && typeof x.part === "string" && PART.test(x.part))
    .map((x) => ({ part: x!.part!, points: typeof x!.points === "number" && x!.points > 0 ? x!.points : null }));
