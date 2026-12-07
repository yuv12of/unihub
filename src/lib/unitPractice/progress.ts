/** Pure rules of unit practice (spec: docs/superpowers/specs/2026-12-06-unit-practice-design.md). */

export type Grade = "full" | "partial" | "none";
export type UnitStateName = "new" | "knowledge" | "questions" | "mastered";

type Run = { total: number | null; correct: number | null; completed_at: string | null };

/** The knowledge check counts the latest complete run only; abandoned runs never count. */
export function knowledgeStatus(runs: Run[], passPct: number): { passed: boolean; lastPct: number | null } {
  const done = runs
    .filter((r) => r.completed_at && r.total)
    .sort((a, b) => (a.completed_at! < b.completed_at! ? -1 : a.completed_at! > b.completed_at! ? 1 : 0));
  const last = done[done.length - 1];
  if (!last) return { passed: false, lastPct: null };
  const pct = Math.round((100 * (last.correct ?? 0)) / last.total!);
  return { passed: pct >= passPct, lastPct: pct };
}

/** Items missed in the last run come first; otherwise the authored order. */
export function orderItems<T extends { id: string }>(items: T[], missedLastRun: Set<string>): T[] {
  return [...items.filter((i) => missedLastRun.has(i.id)), ...items.filter((i) => !missedLastRun.has(i.id))];
}

export function latestGrades(grades: { part_id: string; grade: Grade; created_at: string }[]): Map<string, Grade> {
  const best = new Map<string, { grade: Grade; at: string }>();
  for (const g of grades) {
    const cur = best.get(g.part_id);
    if (!cur || g.created_at >= cur.at) best.set(g.part_id, { grade: g.grade, at: g.created_at });
  }
  return new Map([...best].map(([k, v]) => [k, v.grade]));
}

/**
 * new: nothing yet; knowledge: started but the check isn't passed; questions: check passed, not all
 * authored parts graded full or a review comment still open; mastered: everything done.
 */
export function unitState(input: {
  passed: boolean;
  started?: boolean;
  authoredPartIds: string[];
  grades: Map<string, Grade>;
  openComments: number;
}): UnitStateName {
  if (!input.passed) return input.started || input.grades.size > 0 ? "knowledge" : "new";
  const allFull = input.authoredPartIds.length > 0 && input.authoredPartIds.every((id) => input.grades.get(id) === "full");
  return allFull && input.openComments === 0 ? "mastered" : "questions";
}

/** The suggested next unit: the first by position that isn't mastered. */
export function nextUnitId(units: { id: string; position: number; state: UnitStateName }[]): string | null {
  return [...units].sort((a, b) => a.position - b.position).find((u) => u.state !== "mastered")?.id ?? null;
}

/** A part's solution opens once every checkpoint has a pick and "ניסיתי" was pressed. */
export function solutionVisible(checkpointIds: string[], picked: Set<string>, attempted: boolean): boolean {
  return attempted && checkpointIds.every((id) => picked.has(id));
}

export function stuckTopic(unitTitle: string, n: number, label: string): string {
  return `${unitTitle} · שאלה ${n}${label}`;
}

export function reviewLabel(r: {
  status: "pending" | "done" | "failed";
  note_id: string | null;
  solution_path?: string | null;
}): "מחכה לפתק" | "בבדיקה הלילה" | "נבדק" | "נכשל" {
  if (r.status === "done") return "נבדק";
  if (r.status === "failed") return "נכשל";
  // an uploaded PDF is enough; otherwise the review waits for the Notability note to sync
  return r.note_id || r.solution_path ? "בבדיקה הלילה" : "מחכה לפתק";
}

/** The uploaded file's own name: storage paths end in "<base36 time>-<name>". */
export function solutionFileName(path: string | null | undefined): string | null {
  if (!path) return null;
  const last = path.split("/").pop() ?? "";
  return last.replace(/^[0-9a-z]+-/, "") || last;
}

/** The Notability note name the overnight review looks for. */
export function reviewNoteName(course: string, unit: number, n: number): string {
  return `תרגול ${course} יחידה ${unit} שאלה ${n}`;
}

/** Review comments still waiting for the student: 'ok' comments and ticked ones don't count. */
export function openCommentCount(comments: { tag: string; resolved: boolean }[]): number {
  return comments.filter((c) => c.tag !== "ok" && !c.resolved).length;
}

/**
 * What a self-grade does to the part's stuck point: partial/none adds one unless one is already open;
 * full resolves the open one.
 */
export function stuckChange(grade: Grade, hasOpen: boolean): "add" | "resolve" | "none" {
  if (grade === "full") return hasOpen ? "resolve" : "none";
  return hasOpen ? "none" : "add";
}

/**
 * Replaced solution files that can be deleted from storage: not the one just uploaded and not one
 * that any review still points at (one unit PDF can serve several questions).
 */
export function unusedPaths(replaced: (string | null)[], stillUsed: (string | null)[], current: string): string[] {
  const used = new Set([current, ...stillUsed.filter(Boolean)]);
  return [...new Set(replaced.filter((p): p is string => !!p && !used.has(p)))];
}

/** Latest upload wins: a waiting review takes a new file only from a request made at the same time or later. */
export function isNewerRequest(existing: string | null | undefined, incoming: string): boolean {
  return !existing || Date.parse(incoming) >= Date.parse(existing);
}

/** The database's "one waiting review per question" rule (unique index) rejected an insert. */
export function isUniqueViolation(err: { code?: string; message?: string } | null | undefined): boolean {
  return err?.code === "23505";
}
