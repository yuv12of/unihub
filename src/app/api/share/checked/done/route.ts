import { connection } from "next/server";
import { revalidatePath } from "next/cache";
import { adminClient } from "@/lib/supabase/admin";
import { attachChecked } from "@/lib/checkedAttach";
import { unsignCheckedShare } from "@/lib/checkedShare";
import { BUCKET } from "@/lib/sheetLink";
import { typeLabel } from "@/lib/semester";

/**
 * Last step of the "Unihub ממ״ן בדוק" Shortcut: the PDF is uploaded, so queue tonight's reading.
 * The link from the POST carries everything (signed, 2 hours). Answers plain text for the Shortcut.
 */
const text = (s: string, status = 200) => new Response(s, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function POST(req: Request) {
  await connection();
  const admin = adminClient();
  const p = unsignCheckedShare(new URL(req.url).searchParams.get("t") ?? "", process.env.SUPABASE_SECRET_KEY ?? "");
  if (!admin || !p) return text("הקישור פג או לא תקין. שתפו שוב.", 400);
  const dir = p.path.slice(0, p.path.lastIndexOf("/"));
  const { data: list } = await admin.storage.from(BUCKET).list(dir, { search: p.path.slice(dir.length + 1) });
  if (!list?.some((o) => `${dir}/${o.name}` === p.path)) return text("הקובץ לא הגיע. שתפו שוב.", 409);
  try {
    await attachChecked(admin, p.uid, p.code, p.n, { path: p.path, name: p.name });
    revalidatePath(`/courses/${p.code}/assignment/${p.n}`);
    return text(`התקבל: ${typeLabel.file} ${p.n} (${p.code}). ההערות מחר בבוקר.`);
  } catch (e) {
    return text(e instanceof Error ? e.message : "משהו השתבש. שתפו שוב.", 500);
  }
}
