import { connection } from "next/server";
import { bookCaller } from "@/lib/bookProcess";
import { checkedPath } from "@/lib/checked";
import { checkedChoices, parsePick, signCheckedShare } from "@/lib/checkedShare";
import { BUCKET } from "@/lib/sheetLink";
import { defaultShort, semester, typeLabel } from "@/lib/semester";

/**
 * The Shortcut "Unihub ממ״ן בדוק" (download the checked PDF → share → Unihub ממ״ן בדוק).
 * Auth: Authorization: Bearer <the key from Settings>, owner only (the reading is the owner's task).
 *   GET                  → { "ממ״ן 03 באינפי (מחכה)": "20474-03", … }  (waiting ones first)
 *   POST { name, pick }  → { upload, finish, message }  (PUT the file to upload, then POST finish)
 */
const fail = (error: string, status: number) => Response.json({ error }, { status });

async function caller(req: Request) {
  const c = await bookCaller(req);
  if (!c) return { res: fail("צריך מפתח תקין (הגדרות ← חיבור ל־Google)", 401) } as const;
  const { data: p } = await c.admin.from("profiles").select("is_admin").eq("id", c.uid).maybeSingle();
  if (!p?.is_admin) return { res: fail("קריאת המטלה הבדוקה זמינה כרגע רק לבעל האתר", 403) } as const;
  return { c } as const;
}

export async function GET(req: Request) {
  await connection();
  const r = await caller(req);
  if ("res" in r) return r.res;
  const { admin, uid } = r.c;
  const sem = semester.semester;
  const [{ data: mine }, { data: waiting }] = await Promise.all([
    admin.from("user_courses").select("course_code, short, course:courses(name)").match({ user_id: uid, semester: sem }),
    admin.from("checked_assignments").select("course_code, n").match({ user_id: uid, semester: sem, status: "waiting_file" }),
  ]);
  const codes = (mine ?? []).map((m) => m.course_code as string);
  if (!codes.length) return fail("אין קורסים בסמסטר הזה", 404);
  const { data: files } = await admin.from("assignments").select("course_code, n").eq("semester", sem).eq("type", "file").in("course_code", codes).order("n");
  const short = new Map(
    (mine ?? []).map((m) => {
      const name = (m.course as unknown as { name: string } | null)?.name;
      return [m.course_code as string, (m.short as string | null)?.trim() || (name ? defaultShort(name) : (m.course_code as string))];
    }),
  );
  const list = checkedChoices(
    (files ?? []).map((f) => ({ code: f.course_code as string, short: short.get(f.course_code as string) ?? "", n: f.n as string })),
    (waiting ?? []).map((w) => ({ course_code: w.course_code as string, n: w.n as string })),
  );
  if (!Object.keys(list).length) return fail("אין ממ״נים בסמסטר הזה", 404);
  return Response.json(list);
}

export async function POST(req: Request) {
  await connection();
  const r = await caller(req);
  if ("res" in r) return r.res;
  const { admin, uid } = r.c;
  const body = (await req.json().catch(() => ({}))) as { name?: string; pick?: string };
  const pick = parsePick(body.pick);
  if (!pick) return fail("לא נבחרה מטלה", 400);
  const { data: a } = await admin.from("assignments").select("n").match({ course_code: pick.code, semester: semester.semester, n: pick.n, type: "file" }).maybeSingle();
  if (!a) return fail("המטלה לא נמצאה", 404);
  const raw = String(body.name ?? "").trim().slice(0, 200);
  const name = raw ? (/\.pdf$/i.test(raw) ? raw : `${raw}.pdf`) : `${typeLabel.file} ${pick.n} בדוק.pdf`;
  const path = checkedPath(uid, pick.code, pick.n, Date.now());
  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: true });
  if (error) return fail(error.message, 500);
  const t = signCheckedShare({ uid, code: pick.code, n: pick.n, path, name, exp: Date.now() + 2 * 3600_000 }, process.env.SUPABASE_SECRET_KEY ?? "");
  return Response.json({
    upload: data.signedUrl,
    finish: `${new URL(req.url).origin}/api/share/checked/done?t=${t}`,
    message: `${typeLabel.file} ${pick.n} (${pick.code})`,
  });
}
