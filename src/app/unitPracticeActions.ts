"use server";
/**
 * Unit practice writes (/study/units): knowledge-check answers, checkpoint picks (checked here, so
 * the app's screens never show an answer before a pick; the content tables are readable by approved
 * users, so this is a study aid, not a secret), "ניסיתי", self-grades, review requests and
 * ticking review comments. Rules in lib/unitPractice/progress.
 */
import { refresh } from "next/cache";
import { action, must } from "@/app/guard";
import { addStuck, resolveStuck } from "@/app/actions";
import { semesterSlug } from "@/lib/assignmentFiles";
import { semester } from "@/lib/semester";
import { adminClient } from "@/lib/supabase/admin";
import { reviewNoteName, solutionVisible, stuckChange, stuckTopic, unusedPaths, type Grade } from "@/lib/unitPractice/progress";

const UUID = /^[0-9a-f-]{36}$/i;
function id(v: string, what: string): string {
  if (!UUID.test(v)) throw new Error(`${what} לא תקין`);
  return v;
}

/** Starts a sitting of the unit's knowledge check. */
export async function startKnowledgeRun(unitId: string) {
  return action("startKnowledgeRun", async ({ supabase, userId }) => {
    const { data } = must(await supabase.from("knowledge_runs").insert({ user_id: userId, unit_id: id(unitId, "יחידה") }).select("id").single());
    return { runId: data!.id as string };
  });
}

/**
 * One answer in a run. When every item of the unit has an answer, the run is completed with its
 * score; returns the score then.
 */
export async function answerKnowledge(runId: string, itemId: string, correct: boolean) {
  return action("answerKnowledge", async ({ supabase, userId }) => {
    const { data: run } = must(await supabase.from("knowledge_runs").select("id, unit_id, completed_at").match({ id: id(runId, "סבב"), user_id: userId }).single());
    if (run!.completed_at) throw new Error("הסבב הזה כבר הסתיים");
    must(
      await supabase
        .from("knowledge_answers")
        .upsert({ user_id: userId, run_id: runId, item_id: id(itemId, "פריט"), correct: !!correct }, { onConflict: "run_id,item_id" }),
    );
    const [items, answers] = await Promise.all([
      supabase.from("knowledge_items").select("id").eq("unit_id", run!.unit_id),
      supabase.from("knowledge_answers").select("item_id, correct").eq("run_id", runId),
    ]);
    const total = items.data?.length ?? 0;
    const got = new Map((answers.data ?? []).map((a) => [a.item_id as string, a.correct as boolean]));
    const all = total > 0 && (items.data ?? []).every((i) => got.has(i.id as string));
    if (!all) return { done: false as const };
    const right = [...got.values()].filter(Boolean).length;
    must(await supabase.from("knowledge_runs").update({ total, correct: right, completed_at: new Date().toISOString() }).match({ id: runId, user_id: userId }));
    refresh();
    return { done: true as const, total, correct: right };
  });
}

/** A checkpoint pick: checked on the server; the explanation (and nudge when wrong) come back. */
export async function pickCheckpoint(checkpointId: string, option: number) {
  return action("pickCheckpoint", async ({ supabase, userId }) => {
    const { data: c } = must(
      await supabase.from("practice_checkpoints").select("answer, options, explanation, nudge").eq("id", id(checkpointId, "נקודת ביקורת")).single(),
    );
    const n = Array.isArray(c!.options) ? c!.options.length : 0;
    if (!Number.isInteger(option) || option < 0 || option >= n) throw new Error("בחירה לא תקינה");
    const correct = option === c!.answer;
    must(await supabase.from("checkpoint_picks").insert({ user_id: userId, checkpoint_id: checkpointId, option, correct }));
    return { correct, explanation: c!.explanation as string, nudge: correct ? null : (c!.nudge as string) };
  });
}

/** "ניסיתי": opens the part's solution when every checkpoint has a pick. */
export async function markAttempted(partId: string) {
  return action("markAttempted", async ({ supabase, userId }) => {
    const { data: p } = must(
      await supabase.from("practice_parts").select("id, solution, checklist, practice_checkpoints(id)").eq("id", id(partId, "סעיף")).single(),
    );
    const cps = ((p!.practice_checkpoints as { id: string }[]) ?? []).map((c) => c.id);
    const picks = cps.length ? await supabase.from("checkpoint_picks").select("checkpoint_id").eq("user_id", userId).in("checkpoint_id", cps) : { data: [] };
    const picked = new Set((picks.data ?? []).map((x) => x.checkpoint_id as string));
    if (!solutionVisible(cps, picked, true)) throw new Error("קודם עונים על נקודות הביקורת של הסעיף");
    must(await supabase.from("part_attempts").upsert({ user_id: userId, part_id: partId }, { onConflict: "user_id,part_id", ignoreDuplicates: true }));
    return { solution: p!.solution as string, checklist: (p!.checklist as string[]) ?? [] };
  });
}

/** Self-grade of a part. Partial or none adds a stuck point so the planner weighs the course. */
export async function gradePart(partId: string, grade: Grade, ticks: number[], note?: string) {
  return action("gradePart", async ({ supabase, userId }) => {
    if (!["full", "partial", "none"].includes(grade)) throw new Error("ציון לא תקין");
    const { data: p } = must(
      await supabase
        .from("practice_parts")
        .select("label, checklist, practice_questions(n, practice_units(title, course_code))")
        .eq("id", id(partId, "סעיף"))
        .single(),
    );
    const { data: att } = await supabase.from("part_attempts").select("part_id").match({ user_id: userId, part_id: partId }).maybeSingle();
    if (!att) throw new Error("קודם מסמנים ׳ניסיתי׳ ורואים את הפתרון");
    const max = Array.isArray(p!.checklist) ? p!.checklist.length : 0;
    const clean = [...new Set(ticks.filter((t) => Number.isInteger(t) && t >= 0 && t < max))].sort((a, b) => a - b);
    must(
      await supabase.from("part_grades").insert({
        user_id: userId,
        part_id: partId,
        grade,
        checklist_ticks: clean,
        note: note?.trim().slice(0, 1000) || null,
      }),
    );
    // One open stuck point per part: added on the first partial/none, resolved when graded full.
    const q = p!.practice_questions as unknown as { n: number; practice_units: { title: string; course_code: string } };
    const topic = stuckTopic(q.practice_units.title, q.n, p!.label as string);
    const { data: open } = await supabase.from("stuck_points").select("id").match({ user_id: userId, topic, resolved: false });
    const change = stuckChange(grade, !!open?.length);
    const r =
      change === "add"
        ? await addStuck({ topic, course_code: q.practice_units.course_code })
        : change === "resolve"
          ? await Promise.all(open!.map((s) => resolveStuck(s.id as string, true))).then((all) => all.find((x) => x && typeof x === "object" && "failed" in x))
          : undefined;
    if (r && typeof r === "object" && "failed" in r) throw new Error(String(r.failed));
    refresh();
  });
}

/** Queues the overnight review of a question; returns the Notability note name to use. */
export async function requestReview(questionId: string) {
  return action("requestReview", async ({ supabase, userId, isAdmin }) => {
    if (!isAdmin) throw new Error("הבדיקה הלילית זמינה כרגע רק לבעל האתר");
    const { data: q } = must(
      await supabase.from("practice_questions").select("id, n, practice_units(unit, course_code)").eq("id", id(questionId, "שאלה")).single(),
    );
    const u = q!.practice_units as unknown as { unit: number; course_code: string };
    const noteName = reviewNoteName(u.course_code, u.unit, q!.n as number);
    const { data: open } = await supabase.from("practice_reviews").select("id").match({ user_id: userId, question_id: questionId, status: "pending" }).limit(1);
    if (open?.length) return { noteName };
    must(await supabase.from("practice_reviews").insert({ user_id: userId, question_id: questionId, note_name: noteName }));
    refresh();
    return { noteName };
  });
}

export async function resolveReviewComment(commentId: string, resolved: boolean) {
  return action("resolveReviewComment", async ({ supabase, userId }) => {
    must(await supabase.from("practice_review_comments").update({ resolved: !!resolved }).match({ id: id(commentId, "הערה"), user_id: userId }));
    refresh();
  });
}

const BUCKET = "assignment-files";
const WEEK = 7 * 24 * 3600;

type Sb = Parameters<Parameters<typeof action>[1]>[0]["supabase"];

/**
 * Attaches an uploaded PDF (assignmentUploadUrl, then PUT) to the overnight review of each given
 * question of one course: a waiting request gets the new file, otherwise a new request is made (so
 * re-uploading after a done review asks for a fresh one). The task gets a 7-day signed link. Replaced
 * files are removed from storage unless another review still uses them (one unit PDF can serve
 * several questions).
 */
async function attach(supabase: Sb, userId: string, questionIds: string[], file: { path: string }) {
  if (!questionIds.length) throw new Error("לא נבחרו שאלות");
  const { data: qs } = must(await supabase.from("practice_questions").select("id, n, practice_units(unit, course_code)").in("id", questionIds));
  if ((qs ?? []).length !== new Set(questionIds).size) throw new Error("שאלה לא נמצאה");
  const units = (qs ?? []).map((q) => q.practice_units as unknown as { unit: number; course_code: string });
  const course = units[0].course_code;
  if (units.some((u) => u.course_code !== course)) throw new Error("כל השאלות צריכות להיות מאותו קורס");
  const path = String(file?.path ?? "");
  if (!path.startsWith(`${userId}/${course}/${semesterSlug(semester.semester)}/`) || path.includes("..")) throw new Error("נתיב לא תקין");
  if (!/\.pdf$/i.test(path)) throw new Error("מעלים את הפתרון כקובץ PDF");
  const admin = adminClient();
  if (!admin) throw new Error("העלאת קבצים לא מוגדרת באתר (חסר מפתח שרת)");
  const { data: signed } = await admin.storage.from(BUCKET).createSignedUrl(path, WEEK);
  if (!signed?.signedUrl) throw new Error("הקובץ לא נמצא אחרי ההעלאה. נסו שוב.");
  const row = { solution_path: path, solution_url: signed.signedUrl, requested_at: new Date().toISOString() };
  const replaced: (string | null)[] = [];
  for (const q of qs ?? []) {
    const u = q.practice_units as unknown as { unit: number; course_code: string };
    const { data: waiting } = await supabase
      .from("practice_reviews")
      .select("id, solution_path")
      .match({ user_id: userId, question_id: q.id, status: "pending" })
      .limit(1);
    if (waiting?.length) {
      must(await supabase.from("practice_reviews").update(row).match({ id: waiting[0].id, user_id: userId }));
      replaced.push(waiting[0].solution_path as string | null);
    } else {
      must(
        await supabase
          .from("practice_reviews")
          .insert({ user_id: userId, question_id: q.id, note_name: reviewNoteName(u.course_code, u.unit, q.n as number), ...row }),
      );
    }
  }
  if (replaced.some(Boolean)) {
    const { data: inUse } = await supabase
      .from("practice_reviews")
      .select("solution_path")
      .eq("user_id", userId)
      .in("solution_path", replaced.filter(Boolean) as string[]);
    const gone = unusedPaths(replaced, (inUse ?? []).map((r) => r.solution_path as string), path);
    if (gone.length) await admin.storage.from(BUCKET).remove(gone).catch(() => {});
  }
  refresh();
}

/** One question's solution PDF, for tonight's review. */
export async function attachPracticeSolution(questionId: string, file: { path: string; name: string }) {
  return action("attachPracticeSolution", async ({ supabase, userId, isAdmin }) => {
    if (!isAdmin) throw new Error("הבדיקה הלילית זמינה כרגע רק לבעל האתר");
    await attach(supabase, userId, [id(questionId, "שאלה")], file);
  });
}

/**
 * One PDF with several questions of a unit (each headed "שאלה N"), for tonight's review of each of
 * them. The review reads the file once and finds every question by its heading.
 */
export async function attachUnitSolution(unitId: string, questionIds: string[], file: { path: string; name: string }) {
  return action("attachUnitSolution", async ({ supabase, userId, isAdmin }) => {
    if (!isAdmin) throw new Error("הבדיקה הלילית זמינה כרגע רק לבעל האתר");
    const ids = [...new Set((questionIds ?? []).map((q) => id(q, "שאלה")))];
    const { data: qs } = must(await supabase.from("practice_questions").select("id").eq("unit_id", id(unitId, "יחידה")).in("id", ids));
    if ((qs ?? []).length !== ids.length) throw new Error("השאלות לא שייכות ליחידה");
    await attach(supabase, userId, ids, file);
  });
}
