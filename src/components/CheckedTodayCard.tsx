import Link from "next/link";
import { supabaseEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getCourses } from "@/lib/userdata";
import { semester, themeOf, typeLabel } from "@/lib/semester";
import { needsNudge, type CheckedStatus } from "@/lib/checked";

/** Today: a checked ממ"ן whose checked file still hasn't come in two days after the grading mail. */
export async function CheckedTodayCard() {
  if (!supabaseEnabled) return null;
  const sb = await createClient();
  const [{ data, error }, courses] = await Promise.all([
    sb.from("checked_assignments").select("course_code, n, created_at, status").match({ semester: semester.semester, status: "waiting_file" }),
    getCourses(),
  ]);
  if (error) return null; // table not there yet
  const now = new Date().toISOString();
  const late = (data ?? []).filter((r) => needsNudge({ status: r.status as CheckedStatus, created_at: r.created_at as string }, now));
  if (!late.length) return null;
  return (
    <section className="panel p-4">
      <h2 className="section-title">מטלות בדוקות</h2>
      <p className="mt-1 text-sm text-ink-soft">הקובץ הבדוק עוד לא הגיע, אז הערות הבודק עוד לא נקראו.</p>
      <ul className="mt-2 space-y-1">
        {late.slice(0, 4).map((r) => (
          <li key={`${r.course_code}|${r.n}`}>
            <Link href={`/courses/${r.course_code}/assignment/${r.n}?tool=checked`} className="flex items-center gap-2 rounded-lg py-1.5 text-sm hover:text-ink">
              <span className="size-2 shrink-0 rounded-full" style={{ background: themeOf(courses, r.course_code as string).color }} aria-hidden />
              <span>
                {typeLabel.file} {r.n as string} ב{themeOf(courses, r.course_code as string).short}
              </span>
              <span className="ms-auto text-ink-soft">להביא</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
