"use server";
/**
 * Checked assignments: the tutor's checked PDF of a ממ"ן and its notes per question (lib/checked).
 * The notes are written by the owner's 05:25 task (docs/scheduled-tasks.md, step 9); these actions
 * read them, attach the file, ask for another try and tick a note as understood.
 */
import { action, must, type ActionCtx, type Failed } from "@/app/guard";
import { attachChecked } from "@/lib/checkedAttach";
import { NOTE_KINDS, OU_ASSIGNMENTS_FALLBACK, mistakeLog, stuckTopic, type CheckedNote, type CheckedState, type CheckedStatus, type MistakeLine, type NoteKind } from "@/lib/checked";
import { BUCKET } from "@/lib/sheetLink";
import { hintLog } from "@/lib/studyTools";
import { semester, typeLabel } from "@/lib/semester";
import { adminClient } from "@/lib/supabase/admin";

const CODE = /^\d{5}$/;
const N = /^\d{1,3}$/;
const UUID = /^[0-9a-f-]{36}$/;
const missing = (msg: string) => /does not exist|schema cache|column/i.test(msg);
const HOUR = 3600;
type Sb = ActionCtx["supabase"];
const label = (n: string) => `${typeLabel.file} ${n}`;

async function state(supabase: Sb, userId: string, isAdmin: boolean, code: string, n: string): Promise<CheckedState> {
  const { data: uc } = await supabase.from("user_courses").select("assignments_url").match({ user_id: userId, course_code: code, semester: semester.semester }).maybeSingle();
  const link = (uc?.assignments_url as string | null) ?? "";
  const ouUrl = /^https:\/\/[\w.-]*openu\.ac\.il\//.test(link) ? link : OU_ASSIGNMENTS_FALLBACK;
  const empty: CheckedState = { available: isAdmin, status: null, grade: null, fileName: null, viewUrl: null, error: null, waitingSince: null, ouUrl, notes: [] };
  const { data: row, error } = await supabase
    .from("checked_assignments")
    .select("id, status, grade, file_path, file_name, error, created_at")
    .match({ user_id: userId, course_code: code, semester: semester.semester, n })
    .maybeSingle();
  if (error) {
    if (missing(error.message)) return empty;
    throw new Error(error.message);
  }
  if (!row) return empty;
  const status = row.status as CheckedStatus;
  const { data: rows } = await supabase
    .from("checked_notes")
    .select("id, part, page, points_lost, tutor_note, my_line, kind, takeaway, understood")
    .eq("checked_id", row.id)
    .order("position");
  const notes: CheckedNote[] = (rows ?? [])
    .filter((x) => NOTE_KINDS.includes(x.kind as NoteKind))
    .map((x) => ({
      id: x.id as string,
      part: x.part as string | null,
      page: x.page as number | null,
      pointsLost: x.points_lost === null ? null : Number(x.points_lost),
      tutorNote: x.tutor_note as string,
      myLine: x.my_line as string | null,
      kind: x.kind as NoteKind,
      takeaway: x.takeaway as string | null,
      understood: !!x.understood,
    }));
  let viewUrl: string | null = null;
  if (row.file_path) {
    const { data } = (await adminClient()?.storage.from(BUCKET).createSignedUrl(row.file_path as string, HOUR)) ?? { data: null };
    viewUrl = data?.signedUrl ?? null;
  }
  return {
    available: isAdmin,
    status,
    grade: row.grade as number | null,
    fileName: row.file_name as string | null,
    viewUrl,
    error: row.error as string | null,
    waitingSince: status === "waiting_file" ? (row.created_at as string) : null,
    ouUrl,
    notes,
  };
}

export async function getChecked(code: string, n: string): Promise<CheckedState | Failed> {
  return action("getChecked", async ({ supabase, userId, isAdmin }) => {
    if (!CODE.test(code) || !N.test(n)) throw new Error("מטלה לא תקינה");
    return state(supabase, userId, isAdmin, code, n);
  });
}

/** After the upload (assignmentUploadUrl, then PUT): queue the overnight reading of the checked file. */
export async function attachCheckedFile(code: string, n: string, file: { path: string; name: string }): Promise<CheckedState | Failed> {
  return action("attachCheckedFile", async ({ supabase, userId, isAdmin }) => {
    if (!isAdmin) throw new Error("קריאת המטלה הבדוקה זמינה כרגע רק בחשבון הראשי");
    await attachChecked(supabase, userId, code, n, file);
    return state(supabase, userId, isAdmin, code, n);
  });
}

/** A failed reading: try again tonight, with a fresh week-long link to the same file. */
export async function retryChecked(code: string, n: string): Promise<CheckedState | Failed> {
  return action("retryChecked", async ({ supabase, userId, isAdmin }) => {
    if (!CODE.test(code) || !N.test(n)) throw new Error("מטלה לא תקינה");
    if (!isAdmin) throw new Error("קריאת המטלה הבדוקה זמינה כרגע רק בחשבון הראשי");
    const key = { user_id: userId, course_code: code, semester: semester.semester, n };
    const { data: row } = await supabase.from("checked_assignments").select("id, status, file_path, file_name").match(key).maybeSingle();
    if (!row?.file_path || row.status !== "failed") return state(supabase, userId, isAdmin, code, n);
    await attachChecked(supabase, userId, code, n, { path: row.file_path as string, name: (row.file_name as string | null) ?? "" });
    return state(supabase, userId, isAdmin, code, n);
  });
}

/** "הבנתי": ticks the note and resolves the stuck point its mistake opened (unticking reopens it). */
export async function setCheckedUnderstood(id: string, understood: boolean): Promise<boolean | Failed> {
  return action("setCheckedUnderstood", async ({ supabase, userId }) => {
    if (!UUID.test(id)) throw new Error("הערה לא תקינה");
    const { data: note } = await supabase
      .from("checked_notes")
      .select("id, part, kind, takeaway, tutor_note, checked:checked_assignments(course_code, n)")
      .match({ id, user_id: userId })
      .maybeSingle();
    if (!note) throw new Error("ההערה לא נמצאה");
    must(await supabase.from("checked_notes").update({ understood: !!understood }).match({ id, user_id: userId }));
    if (note.kind === "mistake" || note.kind === "missing") {
      const a = note.checked as unknown as { course_code: string; n: string };
      const topic = stuckTopic(label(a.n), note.part as string | null, ((note.takeaway as string | null) ?? (note.tutor_note as string)));
      await supabase.from("stuck_points").update({ resolved: !!understood }).match({ user_id: userId, course_code: a.course_code, topic });
    }
    return !!understood;
  });
}

/** What to go over before the exam in a course: the tutor's mistakes, then parts where I opened hints. */
export async function getMistakeLog(code: string): Promise<MistakeLine[] | Failed> {
  return action("getMistakeLog", async ({ supabase, userId }) => {
    if (!CODE.test(code)) throw new Error("קורס לא תקין");
    const key = { user_id: userId, course_code: code, semester: semester.semester };
    const [hints, notes] = await Promise.all([
      supabase.from("assignment_hints").select("n, part, topic, levels, revealed, revealed_at").match(key).gt("revealed", 0),
      supabase.from("checked_notes").select("part, kind, takeaway, tutor_note, created_at, checked:checked_assignments!inner(n, course_code, semester)").eq("user_id", userId).eq("checked.course_code", code).eq("checked.semester", semester.semester).order("position"),
    ]);
    if (hints.error && !missing(hints.error.message)) throw new Error(hints.error.message);
    const rows = notes.error ? [] : (notes.data ?? []);
    return mistakeLog(
      hintLog(hints.data ?? []),
      rows.map((x) => ({
        n: (x.checked as unknown as { n: string }).n,
        part: x.part as string | null,
        kind: x.kind as NoteKind,
        takeaway: x.takeaway as string | null,
        tutor_note: x.tutor_note as string,
        created_at: x.created_at as string,
      })),
    );
  });
}
