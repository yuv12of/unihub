import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sheetFor } from "@/lib/assignmentFiles";
import { semester } from "@/lib/semester";
import { adminClient } from "@/lib/supabase/admin";

export const BUCKET = "assignment-files";
export const WEEK = 7 * 24 * 3600;

/**
 * A week-long link to the assignment's own question sheet, for the overnight task (which can't open
 * the private bucket). Null when the assignment has no sheet of its own.
 */
export async function sheetForTask(supabase: SupabaseClient, code: string, n: string): Promise<{ url: string | null } | null> {
  const { data: rows } = await supabase.from("assignment_files").select("id, n, kind, path, url").match({ course_code: code, semester: semester.semester }).order("created_at");
  const file = sheetFor((rows ?? []).map((r) => ({ ...r, pdf: !!r.path && /\.pdf$/i.test(r.path as string) })), n);
  if (!file?.path || file.n !== n) return null;
  const { data } = (await adminClient()?.storage.from(BUCKET).createSignedUrl(file.path as string, WEEK)) ?? { data: null };
  return { url: data?.signedUrl ?? null };
}
