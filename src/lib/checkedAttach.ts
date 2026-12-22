import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkFilePath, isTheSheet, planAttach, type CheckedStatus } from "@/lib/checked";
import { semester } from "@/lib/semester";
import { BUCKET, WEEK, sheetForTask } from "@/lib/sheetLink";
import { adminClient } from "@/lib/supabase/admin";

/**
 * Attaches the tutor's checked PDF (already uploaded to `file.path`) to assignment n, from the site,
 * the bookmark's receive page or the Shortcut. Queues an overnight reading with a week-long link; the
 * grade from the mail is kept; an earlier file of this assignment is removed from storage.
 * Throws a Hebrew error.
 */
export async function attachChecked(supabase: SupabaseClient, userId: string, code: string, n: string, file: { path: string; name: string }): Promise<{ status: CheckedStatus }> {
  if (!/^\d{5}$/.test(code) || !/^\d{1,3}$/.test(n)) throw new Error("מטלה לא תקינה");
  const path = String(file?.path ?? "");
  const bad = checkFilePath(userId, code, path);
  if (bad) throw new Error(bad);
  const { data: sheets } = await supabase.from("assignment_files").select("name").match({ user_id: userId, course_code: code, semester: semester.semester, n, kind: "sheet" });
  if (isTheSheet(file.name, (sheets ?? []).map((s) => String(s.name)))) throw new Error("זה דף המטלה, לא המטלה הבדוקה. באופל הקובץ הבדוק נמצא תחת ״משוב״.");
  const admin = adminClient();
  if (!admin) throw new Error("העלאת קבצים לא מוגדרת באתר (חסר מפתח שרת)");
  const { data: signed } = await admin.storage.from(BUCKET).createSignedUrl(path, WEEK);
  if (!signed?.signedUrl) throw new Error("הקובץ לא נמצא אחרי ההעלאה. נסו שוב.");
  const key = { user_id: userId, course_code: code, semester: semester.semester, n };
  const { data: prev, error } = await supabase.from("checked_assignments").select("id, status, file_path").match(key).maybeSingle();
  if (error) throw new Error(/does not exist|schema cache/i.test(error.message) ? "התכונה תעבוד אחרי עדכון מסד הנתונים" : error.message);
  const sheet = await sheetForTask(supabase, code, n).catch(() => null);
  const plan = planAttach(
    prev ? { status: prev.status as CheckedStatus, file_path: prev.file_path as string | null } : null,
    { path, name: file.name },
    signed.signedUrl,
    sheet?.url ?? null,
    new Date().toISOString(),
  );
  const w = prev
    ? await supabase.from("checked_assignments").update(plan.row).match({ id: prev.id, user_id: userId })
    : await supabase.from("checked_assignments").upsert({ ...key, ...plan.row }, { onConflict: "user_id,course_code,semester,n" });
  if (w.error) throw new Error(w.error.message);
  if (plan.remove) await admin.storage.from(BUCKET).remove([plan.remove]).catch(() => {});
  return { status: plan.row.status };
}
