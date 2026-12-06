/**
 * Reads for unit practice (/study/units). Part solutions, checklists and checkpoint answers are
 * stripped on the server until the rules in lib/unitPractice/progress open them.
 * Every read treats a missing table (0047 not applied) or an error as empty.
 */
import "server-only";
import { supabaseEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import {
  knowledgeStatus,
  latestGrades,
  nextUnitId,
  openCommentCount,
  orderItems,
  solutionFileName,
  solutionVisible,
  unitState,
  type Grade,
  type UnitStateName,
} from "@/lib/unitPractice/progress";

export type UnitCard = {
  id: string;
  course_code: string;
  unit: number;
  title: string;
  state: UnitStateName;
  lastPct: number | null;
  questionsDone: number;
  questionsTotal: number;
  next: boolean;
};

export type ItemView = {
  id: string;
  kind: "mcq" | "truefalse" | "recall";
  prompt: string;
  options: string[] | null;
  answer: number | boolean | string;
  explanation: string;
  ref: string | null;
};

export type CheckpointView = {
  id: string;
  prompt: string;
  options: string[];
  /** the latest pick, with the explanation (and the nudge when it was wrong) */
  picked: { option: number; correct: boolean; explanation: string; nudge: string | null } | null;
};

export type PartView = {
  id: string;
  label: string;
  prompt: string;
  points: number;
  checkpoints: CheckpointView[];
  attempted: boolean;
  /** null until solutionVisible */
  solution: string | null;
  checklist: string[] | null;
  grade: Grade | null;
  ticks: number[];
};

export type ReviewComment = { id: string; part_label: string | null; tag: string; comment: string; fix: string | null; resolved: boolean };
export type ReviewView = {
  id: string;
  note_name: string;
  note_id: string | null;
  status: "pending" | "done" | "failed";
  summary: string | null;
  error: string | null;
  requested_at: string;
  solution_path: string | null;
  /** my uploaded PDF: its name and a 1-hour link to open it */
  solution: { name: string; url: string | null } | null;
  comments: ReviewComment[];
};

export type QuestionView = {
  id: string;
  n: number;
  style: "maman" | "exam";
  title: string;
  intro: string;
  difficulty: number;
  source: "authored" | "followup";
  parent_n: number | null;
  parts: PartView[];
  review: ReviewView | null;
};

export type UnitView = {
  unit: { id: string; course_code: string; unit: number; title: string; pass_pct: number };
  chapterLink: { bookId: string; idx: number } | null;
  items: ItemView[];
  knowledge: { passed: boolean; lastPct: number | null; missed: number };
  state: UnitStateName;
  questions: QuestionView[];
};

type Sb = Awaited<ReturnType<typeof createClient>>;

async function uid(sb: Sb): Promise<string | null> {
  const { data } = await sb.auth.getClaims();
  return (data?.claims?.sub as string | undefined) ?? null;
}

/** All units of a course with the signed-in user's state. */
export async function getUnits(course: string): Promise<UnitCard[]> {
  if (!supabaseEnabled || !/^\d{5}$/.test(course)) return [];
  const sb = await createClient();
  const me = await uid(sb);
  if (!me) return [];
  const units = await sb.from("practice_units").select("id, course_code, unit, title, pass_pct, position").eq("course_code", course).order("position");
  if (units.error || !units.data?.length) return [];
  const ids = units.data.map((u) => u.id as string);
  const [qs, runs, reviews] = await Promise.all([
    sb.from("practice_questions").select("id, unit_id, source, practice_parts(id)").in("unit_id", ids),
    sb.from("knowledge_runs").select("unit_id, total, correct, completed_at, started_at").eq("user_id", me).in("unit_id", ids),
    sb.from("practice_reviews").select("question_id, practice_review_comments(tag, resolved)").eq("user_id", me),
  ]);
  const partIds = (qs.data ?? []).flatMap((q) => ((q.practice_parts as { id: string }[]) ?? []).map((p) => p.id));
  const grades = partIds.length
    ? await sb.from("part_grades").select("part_id, grade, created_at").eq("user_id", me).in("part_id", partIds)
    : { data: [] as { part_id: string; grade: Grade; created_at: string }[] };
  const latest = latestGrades((grades.data ?? []) as { part_id: string; grade: Grade; created_at: string }[]);
  const openByQuestion = new Map<string, number>();
  for (const r of reviews.data ?? []) {
    const open = openCommentCount((r.practice_review_comments as { tag: string; resolved: boolean }[]) ?? []);
    openByQuestion.set(r.question_id as string, (openByQuestion.get(r.question_id as string) ?? 0) + open);
  }

  const cards = units.data.map((u) => {
    const mine = (qs.data ?? []).filter((q) => q.unit_id === u.id);
    const authored = mine.filter((q) => q.source === "authored");
    const authoredPartIds = authored.flatMap((q) => ((q.practice_parts as { id: string }[]) ?? []).map((p) => p.id));
    const unitRuns = (runs.data ?? []).filter((r) => r.unit_id === u.id);
    const k = knowledgeStatus(unitRuns, u.pass_pct as number);
    const grades = new Map([...latest].filter(([id]) => mine.some((q) => ((q.practice_parts as { id: string }[]) ?? []).some((p) => p.id === id))));
    const openComments = mine.reduce((s, q) => s + (openByQuestion.get(q.id as string) ?? 0), 0);
    const state = unitState({ passed: k.passed, started: unitRuns.length > 0, authoredPartIds, grades, openComments });
    const questionsDone = authored.filter((q) => {
      const parts = (q.practice_parts as { id: string }[]) ?? [];
      return parts.length > 0 && parts.every((p) => latest.has(p.id));
    }).length;
    return {
      id: u.id as string,
      course_code: u.course_code as string,
      unit: u.unit as number,
      title: u.title as string,
      position: u.position as number,
      state,
      lastPct: k.lastPct,
      questionsDone,
      questionsTotal: authored.length,
      next: false,
    };
  });
  const next = nextUnitId(cards);
  return cards.map(({ position: _p, ...c }) => ({ ...c, next: c.id === next }));
}

/** One unit with everything its page needs, solutions stripped until opened. */
export async function getUnit(unitId: string): Promise<UnitView | null> {
  if (!supabaseEnabled || !/^[0-9a-f-]{36}$/i.test(unitId)) return null;
  const sb = await createClient();
  const me = await uid(sb);
  if (!me) return null;
  const { data: u } = await sb.from("practice_units").select("id, course_code, unit, title, pass_pct, chapter_match").eq("id", unitId).maybeSingle();
  if (!u) return null;

  const [items, qs, runs] = await Promise.all([
    sb.from("knowledge_items").select("id, kind, prompt, options, answer, explanation, ref, position").eq("unit_id", unitId).order("position"),
    sb
      .from("practice_questions")
      .select(
        "id, n, style, title, intro, difficulty, source, parent_id, practice_parts(id, label, position, prompt, solution, checklist, points, practice_checkpoints(id, position, prompt, options, answer, explanation, nudge))",
      )
      .eq("unit_id", unitId)
      .order("n"),
    sb.from("knowledge_runs").select("id, total, correct, completed_at, started_at").eq("user_id", me).eq("unit_id", unitId).order("started_at", { ascending: false }),
  ]);

  type Cp = { id: string; position: number; prompt: string; options: string[]; answer: number; explanation: string; nudge: string };
  type Pt = { id: string; label: string; position: number; prompt: string; solution: string; checklist: string[]; points: number; practice_checkpoints: Cp[] };
  const questions = (qs.data ?? []) as unknown as {
    id: string; n: number; style: "maman" | "exam"; title: string; intro: string; difficulty: number; source: "authored" | "followup"; parent_id: string | null; practice_parts: Pt[];
  }[];
  const parts = questions.flatMap((q) => q.practice_parts);
  const partIds = parts.map((p) => p.id);
  const cpIds = parts.flatMap((p) => p.practice_checkpoints.map((c) => c.id));
  const qIds = questions.map((q) => q.id);

  const lastDone = (runs.data ?? []).find((r) => r.completed_at);
  const [picks, attempts, grades, reviews, missed] = await Promise.all([
    cpIds.length ? sb.from("checkpoint_picks").select("checkpoint_id, option, correct, created_at").eq("user_id", me).in("checkpoint_id", cpIds).order("created_at") : Promise.resolve({ data: [] }),
    partIds.length ? sb.from("part_attempts").select("part_id").eq("user_id", me).in("part_id", partIds) : Promise.resolve({ data: [] }),
    partIds.length ? sb.from("part_grades").select("part_id, grade, checklist_ticks, created_at").eq("user_id", me).in("part_id", partIds).order("created_at") : Promise.resolve({ data: [] }),
    qIds.length
      ? sb
          .from("practice_reviews")
          .select("id, question_id, note_name, note_id, status, summary, error, requested_at, solution_path, practice_review_comments(id, position, part_label, tag, comment, fix, resolved)")
          .eq("user_id", me)
          .in("question_id", qIds)
          .order("requested_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    lastDone ? sb.from("knowledge_answers").select("item_id, correct").eq("run_id", lastDone.id) : Promise.resolve({ data: [] }),
  ]);

  const pickBy = new Map<string, { option: number; correct: boolean }>();
  for (const p of (picks.data ?? []) as { checkpoint_id: string; option: number; correct: boolean }[]) pickBy.set(p.checkpoint_id, p);
  const attempted = new Set(((attempts.data ?? []) as { part_id: string }[]).map((a) => a.part_id));
  const gradeRows = (grades.data ?? []) as { part_id: string; grade: Grade; checklist_ticks: number[]; created_at: string }[];
  const latest = latestGrades(gradeRows);
  const ticksBy = new Map<string, number[]>();
  for (const g of gradeRows) ticksBy.set(g.part_id, g.checklist_ticks ?? []);
  const reviewBy = new Map<string, ReviewView>();
  for (const r of (reviews.data ?? []) as (Omit<ReviewView, "comments" | "solution"> & { question_id: string; practice_review_comments: (ReviewComment & { position: number })[] })[]) {
    if (reviewBy.has(r.question_id)) continue; // newest first
    const { practice_review_comments, question_id: _q, ...rest } = r;
    reviewBy.set(r.question_id, {
      ...rest,
      solution: null,
      comments: [...(practice_review_comments ?? [])].sort((a, b) => a.position - b.position).map(({ position: _p, ...c }) => c),
    });
  }
  // short links to my own uploaded PDFs (the bucket is private; only paths in my folder are signed)
  const mine = [...reviewBy.values()].filter((r) => r.solution_path?.startsWith(`${me}/`));
  const storage = mine.length ? adminClient()?.storage.from("assignment-files") : undefined;
  await Promise.all(
    mine.map(async (r) => {
      const { data } = (await storage?.createSignedUrl(r.solution_path!, 3600)) ?? { data: null };
      r.solution = { name: solutionFileName(r.solution_path) ?? "פתרון.pdf", url: data?.signedUrl ?? null };
    }),
  );
  const nByQ = new Map(questions.map((q) => [q.id, q.n]));

  const missedIds = new Set(((missed.data ?? []) as { item_id: string; correct: boolean }[]).filter((a) => !a.correct).map((a) => a.item_id));
  const itemViews: ItemView[] = ((items.data ?? []) as (ItemView & { position: number })[]).map(({ position: _p, ...i }) => i);
  const k = knowledgeStatus(runs.data ?? [], u.pass_pct as number);

  const questionViews: QuestionView[] = questions.map((q) => ({
    id: q.id,
    n: q.n,
    style: q.style,
    title: q.title,
    intro: q.intro,
    difficulty: q.difficulty,
    source: q.source,
    parent_n: q.parent_id ? (nByQ.get(q.parent_id) ?? null) : null,
    review: reviewBy.get(q.id) ?? null,
    parts: [...q.practice_parts]
      .sort((a, b) => a.position - b.position)
      .map((p) => {
        const cps = [...p.practice_checkpoints].sort((a, b) => a.position - b.position);
        const open = solutionVisible(cps.map((c) => c.id), new Set(cps.filter((c) => pickBy.has(c.id)).map((c) => c.id)), attempted.has(p.id));
        return {
          id: p.id,
          label: p.label,
          prompt: p.prompt,
          points: p.points,
          attempted: attempted.has(p.id),
          solution: open ? p.solution : null,
          checklist: open ? p.checklist : null,
          grade: latest.get(p.id) ?? null,
          ticks: ticksBy.get(p.id) ?? [],
          checkpoints: cps.map((c) => {
            const pick = pickBy.get(c.id);
            return {
              id: c.id,
              prompt: c.prompt,
              options: c.options,
              picked: pick ? { option: pick.option, correct: pick.correct, explanation: c.explanation, nudge: pick.correct ? null : c.nudge } : null,
            };
          }),
        };
      }),
  }));

  const authoredPartIds = questions.filter((q) => q.source === "authored").flatMap((q) => q.practice_parts.map((p) => p.id));
  const openComments = [...reviewBy.values()].reduce((s, r) => s + openCommentCount(r.comments), 0);

  return {
    unit: { id: u.id as string, course_code: u.course_code as string, unit: u.unit as number, title: u.title as string, pass_pct: u.pass_pct as number },
    chapterLink: await chapterLinkFor(sb, u.course_code as string, u.chapter_match as string | null),
    items: orderItems(itemViews, missedIds),
    knowledge: { ...k, missed: missedIds.size },
    state: unitState({ passed: k.passed, started: (runs.data ?? []).length > 0, authoredPartIds, grades: latest, openComments }),
    questions: questionViews,
  };
}

/** The user's book chapter whose title matches the unit's regex, for "לקרוא שוב". */
async function chapterLinkFor(sb: Sb, course: string, match: string | null): Promise<{ bookId: string; idx: number } | null> {
  if (!match) return null;
  let re: RegExp;
  try {
    re = new RegExp(match);
  } catch {
    return null;
  }
  const { data } = await sb.from("books").select("id, course_code, book_chapters(idx, title)").eq("course_code", course);
  for (const b of data ?? []) {
    const ch = ((b.book_chapters as { idx: number; title: string }[]) ?? []).sort((a, c) => a.idx - c.idx).find((c) => re.test(c.title));
    if (ch) return { bookId: b.id as string, idx: ch.idx };
  }
  return null;
}
