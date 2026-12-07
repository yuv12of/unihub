import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { semesterSlug } from "@/lib/assignmentFiles";
import { semester } from "@/lib/semester";
import { adminClient } from "@/lib/supabase/admin";
import { reviewNoteName, unusedPaths } from "@/lib/unitPractice/progress";

export const BUCKET = "assignment-files";
const WEEK = 7 * 24 * 3600;

/** Throws the database error (callers wrap this in an action or answer it as text). */
function ok<T extends { error: { message: string } | null }>(r: T): T {
  if (r.error) throw new Error(r.error.message);
  return r;
}


/**
 * Attaches an uploaded PDF (assignmentUploadUrl, then PUT) to the overnight review of each given
 * question of one course: a waiting request gets the new file, otherwise a new request is made (so
 * re-uploading after a done review asks for a fresh one). The task gets a 7-day signed link. Replaced
 * files are removed from storage unless another review still uses them (one unit PDF can serve
 * several questions).
 */
export async function attachSolution(supabase: SupabaseClient, userId: string, questionIds: string[], filePath: string): Promise<{ course: string; units: number[]; ns: number[] }> {
  if (!questionIds.length) throw new Error("לא נבחרו שאלות");
  const { data: qs } = ok(await supabase.from("practice_questions").select("id, n, practice_units(unit, course_code)").in("id", questionIds));
  if ((qs ?? []).length !== new Set(questionIds).size) throw new Error("שאלה לא נמצאה");
  const units = (qs ?? []).map((q) => q.practice_units as unknown as { unit: number; course_code: string });
  const course = units[0].course_code;
  if (units.some((u) => u.course_code !== course)) throw new Error("כל השאלות צריכות להיות מאותו קורס");
  const path = String(filePath ?? "");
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
      ok(await supabase.from("practice_reviews").update(row).match({ id: waiting[0].id, user_id: userId }));
      replaced.push(waiting[0].solution_path as string | null);
    } else {
      ok(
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
  return {
    course,
    units: [...new Set(units.map((u) => u.unit))],
    ns: (qs ?? []).map((q) => q.n as number).sort((a, b) => a - b),
  };
}

