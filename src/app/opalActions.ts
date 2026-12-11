"use server";
/**
 * The Opal sync (lib/opal, lib/opalScript): what the bookmark read on Opal, saved. Each assignment's own
 * Opal page, status, grade and points per question (opal_assignments); every grade Opal shows goes into my
 * progress; a checked ממ"ן with no marked-up file is marked done (nothing to read). Checked files are
 * attached separately (attachCheckedFile), owner only.
 */
import { action, type Failed } from "@/app/guard";
import { OPAL_ORIGIN, cleanOpalMessage, planOpalSync, type OpalItem } from "@/lib/opal";
import { semester } from "@/lib/semester";

export interface OpalSyncResult {
  links: number;
  grades: { code: string; n: string; grade: number }[];
  noFile: { code: string; n: string }[];
}

export async function saveOpalSync(raw: OpalItem[]): Promise<OpalSyncResult | Failed> {
  return action("saveOpalSync", async ({ supabase, userId, isAdmin }) => {
    const sem = semester.semester;
    const [{ data: mine }, { data: catalog }] = await Promise.all([
      supabase.from("user_courses").select("course_code").match({ user_id: userId, semester: sem }),
      supabase.from("assignments").select("course_code, n, type").eq("semester", sem),
    ]);
    const codes = (mine ?? []).map((m) => m.course_code as string);
    const known = (catalog ?? []).filter((a) => codes.includes(a.course_code as string));
    const courses = codes.map((code) => ({ code, files: known.filter((a) => a.course_code === code && a.type === "file").map((a) => a.n as string) }));
    // checked again here: the browser's copy is never trusted
    const clean = cleanOpalMessage(OPAL_ORIGIN, { type: "unihub-opal", items: raw, files: [] }, courses);
    if (!clean) throw new Error("נתונים לא תקינים מאופל");
    const items = clean.items.filter((i) => known.some((a) => a.course_code === i.code && a.n === i.n));
    if (!items.length) return { links: 0, grades: [], noFile: [] };
    const now = new Date().toISOString();
    const w = await supabase.from("opal_assignments").upsert(
      items.map((i) => ({ user_id: userId, course_code: i.code, semester: sem, n: i.n, kind: i.kind, url: i.url, status: i.status, grade: i.grade, parts: i.parts, synced_at: now })),
      { onConflict: "user_id,course_code,semester,n" },
    );
    if (w.error) throw new Error(/does not exist|schema cache/i.test(w.error.message) ? "הסנכרון יעבוד אחרי עדכון מסד הנתונים" : w.error.message);

    const { data: rows } = isAdmin
      ? await supabase.from("checked_assignments").select("course_code, n, status").match({ user_id: userId, semester: sem })
      : { data: [] };
    const plan = planOpalSync(items, (rows ?? []) as { course_code: string; n: string; status: string }[]);
    // grades: what Opal shows is the record (the mail rule can miss a letter)
    const { data: prog } = await supabase.from("assignment_progress").select("course_code, n, grade").match({ user_id: userId, semester: sem });
    const changed = plan.grades.filter((g) => !(prog ?? []).some((p) => p.course_code === g.code && p.n === g.n && p.grade === g.grade));
    if (changed.length) {
      const up = await supabase
        .from("assignment_progress")
        .upsert(changed.map((g) => ({ user_id: userId, course_code: g.code, semester: sem, n: g.n, status: "submitted", grade: g.grade })), { onConflict: "user_id,course_code,semester,n" });
      if (up.error) throw new Error(up.error.message);
    }
    const noFile: { code: string; n: string }[] = [];
    if (isAdmin) {
      for (const c of plan.checked) {
        const row = { user_id: userId, course_code: c.code, semester: sem, n: c.n, grade: c.grade, ...(c.status ? { status: c.status, done_at: now } : {}) };
        const exists = (rows ?? []).some((r) => r.course_code === c.code && r.n === c.n);
        const res = exists
          ? await supabase.from("checked_assignments").update(row).match({ user_id: userId, course_code: c.code, semester: sem, n: c.n })
          : c.status
            ? await supabase.from("checked_assignments").insert(row)
            : { error: null };
        if (res.error) throw new Error(res.error.message);
        if (c.status === "done") noFile.push({ code: c.code, n: c.n });
      }
    }
    return { links: items.filter((i) => i.url).length, grades: changed, noFile };
  });
}
