import { connection } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bookCaller } from "@/lib/bookProcess";
import { semesterSlug } from "@/lib/assignmentFiles";
import { safeFile } from "@/lib/meetupShare";
import { BUCKET } from "@/lib/practiceAttach";
import { defaultShort, semester } from "@/lib/semester";
import { courseCode, parseQuestionNumbers, questionLabel, signShare, unitLabel, unitRef } from "@/lib/unitPractice/share";

/**
 * The iPad Shortcut "Unihub תרגול" (Notability → share → Unihub תרגול). Auth: Authorization: Bearer
 * <the key from Settings>. The Shortcut asks with pop-up lists, one call each:
 *   GET                 → { "<course label>": "<code>" }       (courses that have practice units)
 *   GET ?course=<code>  → { "<unit label>": "<unit id>" }
 *   GET ?unit=<id>      → ["שאלה 1 · …", …]                     (pick several: the questions in the file)
 *   POST { name, unit, questions } → { upload, finish, message } (PUT the file to upload, then POST finish)
 * course may also be the picked label ("אינפי 1 (20474)"), and unit the picked label ("יחידה 2 · …")
 * when course is given too, so the Shortcut can skip "Get Dictionary Value". An empty course/unit is an
 * error (it used to fall back to the course list, which looked like being asked for the course again).
 * The overnight review is the owner's, so only the owner's account may use it.
 */

const fail = (error: string, status: number) => Response.json({ error }, { status });

async function caller(req: Request) {
  const c = await bookCaller(req);
  if (!c) return { res: fail("צריך מפתח תקין (הגדרות ← חיבור ל־Google)", 401) };
  const { data: p } = await c.admin.from("profiles").select("is_admin").eq("id", c.uid).maybeSingle();
  if (!p?.is_admin) return { res: fail("הבדיקה הלילית זמינה כרגע רק לבעל האתר", 403) };
  return { c };
}

async function courseLabels(admin: SupabaseClient, uid: string): Promise<Record<string, string>> {
  const [{ data: units }, { data: mine }] = await Promise.all([
    admin.from("practice_units").select("course_code"),
    admin.from("user_courses").select("course_code, short, course:courses(name)").match({ user_id: uid, semester: semester.semester }),
  ]);
  const have = new Set((units ?? []).map((u) => u.course_code as string));
  const out: Record<string, string> = {};
  for (const m of mine ?? []) {
    const code = m.course_code as string;
    if (!have.has(code)) continue;
    const name = (m.course as unknown as { name: string } | null)?.name;
    const short = (m.short as string | null)?.trim() || (name ? defaultShort(name) : code);
    out[`${short} (${code})`] = code;
  }
  return out;
}

/** The unit the Shortcut means: by id, or by number within the course. */
type UnitRow = { id: string; unit: number; course_code: string };
async function findUnit(admin: SupabaseClient, unit: unknown, course: unknown): Promise<{ unit: UnitRow; error?: undefined } | { error: string; unit?: undefined }> {
  const ref = unitRef(unit);
  if (!ref) return { error: "לא התקבלה יחידה: בכתובת או בשדה unit צריך להופיע המשתנה של היחידה שנבחרה (ולא ריק)." };
  if ("id" in ref) {
    const { data } = await admin.from("practice_units").select("id, unit, course_code").eq("id", ref.id).maybeSingle();
    return data ? { unit: data as UnitRow } : { error: "היחידה לא נמצאה" };
  }
  const code = courseCode(course);
  if (!code) return { error: "כשהיחידה נשלחת בשמה, צריך לשלוח גם את הקורס (course)." };
  const { data } = await admin.from("practice_units").select("id, unit, course_code").match({ course_code: code, unit: ref.unit }).maybeSingle();
  return data ? { unit: data as UnitRow } : { error: `אין יחידה ${ref.unit} בקורס ${code}` };
}

export async function GET(req: Request) {
  await connection();
  const r = await caller(req);
  if ("res" in r) return r.res;
  const { admin, uid } = r.c;
  const url = new URL(req.url);
  const q = url.searchParams;

  if (q.has("unit")) {
    const u = await findUnit(admin, q.get("unit"), q.get("course"));
    if (u.error !== undefined) return fail(u.error, 400);
    const { data } = await admin.from("practice_questions").select("n, title").eq("unit_id", u.unit.id).order("n");
    if (!data?.length) return fail("אין שאלות ביחידה הזו", 404);
    return Response.json(data.map((x) => questionLabel(x.n as number, x.title as string)));
  }
  if (q.has("course")) {
    const course = courseCode(q.get("course"));
    if (!course) return fail("לא התקבל קורס: הכתובת צריכה להסתיים במשתנה של הקורס שנבחר (ולא ריק).", 400);
    const { data } = await admin.from("practice_units").select("id, unit, title").eq("course_code", course).order("position");
    if (!data?.length) return fail("אין יחידות תרגול לקורס הזה", 404);
    return Response.json(Object.fromEntries(data.map((u) => [unitLabel(u.unit as number, u.title as string), u.id as string])));
  }
  const courses = await courseLabels(admin, uid);
  if (!Object.keys(courses).length) return fail("אין עדיין יחידות תרגול לקורסים שלך", 404);
  return Response.json(courses);
}

export async function POST(req: Request) {
  await connection();
  const r = await caller(req);
  if ("res" in r) return r.res;
  const { admin, uid } = r.c;
  const url = new URL(req.url);
  const body = (await req.json().catch(() => ({}))) as { name?: string; unit?: string; course?: string; questions?: unknown };
  const found = await findUnit(admin, body.unit, body.course);
  if (found.error !== undefined) return fail(found.error, 400);
  const unit = found.unit;
  const unitId = unit.id as string;
  const ns = parseQuestionNumbers(body.questions);
  if (!ns.length) return fail("לא נבחרו שאלות", 400);
  const { data: qs } = await admin.from("practice_questions").select("id, n").eq("unit_id", unitId).in("n", ns);
  if ((qs ?? []).length !== ns.length) return fail("חלק מהשאלות לא נמצאו ביחידה", 400);

  const raw = String(body.name ?? "פתרון").trim().slice(0, 200) || "פתרון";
  const name = /\.pdf$/i.test(raw) ? raw : `${raw}.pdf`;
  const code = unit.course_code as string;
  const path = `${uid}/${code}/${semesterSlug(semester.semester)}/${Date.now().toString(36)}-${safeFile(name)}`;
  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: true });
  if (error) return fail(error.message, 500);
  const t = signShare(
    { uid, unit: unitId, questions: (qs ?? []).map((q) => q.id as string), path, name, exp: Date.now() + 2 * 3600_000 },
    process.env.SUPABASE_SECRET_KEY ?? "",
  );
  return Response.json({
    upload: data.signedUrl,
    finish: `${url.origin}/api/share/practice/done?t=${t}`,
    message: `יחידה ${unit.unit}, שאלות ${ns.sort((a, b) => a - b).join(", ")}`,
  });
}
