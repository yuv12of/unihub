import { connection } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bookCaller } from "@/lib/bookProcess";
import { semesterSlug } from "@/lib/assignmentFiles";
import { safeFile } from "@/lib/meetupShare";
import { BUCKET } from "@/lib/practiceAttach";
import { defaultShort, semester } from "@/lib/semester";
import { parseQuestionNumbers, questionLabel, signShare, unitLabel } from "@/lib/unitPractice/share";

/**
 * The iPad Shortcut "Unihub תרגול" (Notability → share → Unihub תרגול). Auth: Authorization: Bearer
 * <the key from Settings>. The Shortcut asks with pop-up lists, one call each:
 *   GET                 → { "<course label>": "<code>" }       (courses that have practice units)
 *   GET ?course=<code>  → { "<unit label>": "<unit id>" }
 *   GET ?unit=<id>      → ["שאלה 1 · …", …]                     (pick several: the questions in the file)
 *   POST { name, unit, questions } → { upload, finish, message } (PUT the file to upload, then POST finish)
 * The overnight review is the owner's, so only the owner's account may use it.
 */

const UUID = /^[0-9a-f-]{36}$/i;
const fail = (error: string, status: number) => Response.json({ error }, { status });

async function caller(req: Request) {
  const c = await bookCaller(req);
  if (!c) return { res: fail("צריך מפתח תקין (הגדרות ← חיבור ל־Google)", 401) } as const;
  const { data: p } = await c.admin.from("profiles").select("is_admin").eq("id", c.uid).maybeSingle();
  if (!p?.is_admin) return { res: fail("הבדיקה הלילית זמינה כרגע רק לבעל האתר", 403) } as const;
  return { c } as const;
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

export async function GET(req: Request) {
  await connection();
  const r = await caller(req);
  if ("res" in r) return r.res;
  const { admin, uid } = r.c;
  const url = new URL(req.url);
  const course = url.searchParams.get("course");
  const unit = url.searchParams.get("unit");

  if (unit) {
    if (!UUID.test(unit)) return fail("יחידה לא תקינה", 400);
    const { data } = await admin.from("practice_questions").select("n, title").eq("unit_id", unit).order("n");
    if (!data?.length) return fail("אין שאלות ביחידה הזו", 404);
    return Response.json(data.map((q) => questionLabel(q.n as number, q.title as string)));
  }
  if (course) {
    if (!/^\d{5}$/.test(course)) return fail("קורס לא תקין", 400);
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
  const body = (await req.json().catch(() => ({}))) as { name?: string; unit?: string; questions?: unknown };
  const unitId = String(body.unit ?? "").trim();
  if (!UUID.test(unitId)) return fail("לא נבחרה יחידה", 400);
  const { data: unit } = await admin.from("practice_units").select("id, unit, course_code").eq("id", unitId).maybeSingle();
  if (!unit) return fail("היחידה לא נמצאה", 404);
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
