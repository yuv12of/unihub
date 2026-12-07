import { connection } from "next/server";
import { revalidatePath } from "next/cache";
import { adminClient } from "@/lib/supabase/admin";
import { BUCKET, attachSolution } from "@/lib/practiceAttach";
import { unsignShare } from "@/lib/unitPractice/share";

/**
 * Last step of the "Unihub תרגול" Shortcut: the PDF is uploaded, so send the chosen questions to
 * tonight's review with it. The link from the POST carries everything (signed, 2 hours). Answers plain
 * text, for the Shortcut's notification.
 */
const text = (s: string, status = 200) => new Response(s, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function POST(req: Request) {
  await connection();
  const admin = adminClient();
  const p = unsignShare(new URL(req.url).searchParams.get("t") ?? "", process.env.SUPABASE_SECRET_KEY ?? "");
  if (!admin || !p) return text("הקישור פג או לא תקין. שתפו שוב.", 400);
  const dir = p.path.slice(0, p.path.lastIndexOf("/"));
  const { data: list } = await admin.storage.from(BUCKET).list(dir, { search: p.path.slice(dir.length + 1) });
  if (!list?.some((o) => `${dir}/${o.name}` === p.path)) return text("הקובץ לא הגיע. שתפו שוב.", 409);
  try {
    const r = await attachSolution(admin, p.uid, p.questions, p.path);
    revalidatePath(`/study/units/${p.unit}`);
    revalidatePath("/study/units");
    return text(`נשלח לבדיקה הלילה: יחידה ${r.units.join(", ")}, שאלות ${r.ns.join(", ")}.`);
  } catch (e) {
    return text(e instanceof Error ? e.message : "משהו השתבש. שתפו שוב.", 500);
  }
}
