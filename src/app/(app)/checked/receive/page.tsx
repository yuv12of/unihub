import { Suspense } from "react";
import { connection } from "next/server";
import { OpalReceive } from "@/components/OpalReceive";
import { isOpalCourseList } from "@/lib/opal";
import { supabaseEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getCourses } from "@/lib/userdata";
import { semester } from "@/lib/semester";

/** Where the Unihub bookmark on Opal sends my assignments: links, statuses, grades and checked files (lib/opal). */
export default function ReceivePage() {
  return (
    <>
      <h1 className="font-display text-4xl">סנכרון מאופל</h1>
      <Suspense fallback={<div className="mt-8 h-40 animate-pulse rounded-xl bg-rule/60" aria-hidden />}>
        <Receive />
      </Suspense>
    </>
  );
}

async function Receive() {
  await connection();
  if (!supabaseEnabled) return <p className="mt-6">זמין אחרי התחברות.</p>;
  const sb = await createClient();
  const [{ data: me }, { data: links }, { data: have }, courses] = await Promise.all([
    sb.from("profiles").select("is_admin").maybeSingle(),
    sb.from("user_courses").select("course_code, assignments_url").eq("semester", semester.semester),
    sb.from("checked_assignments").select("course_code, n").eq("semester", semester.semester).not("file_path", "is", null),
    getCourses(),
  ]);
  const lists = (links ?? [])
    .map((l) => ({ code: l.course_code as string, url: (l.assignments_url as string | null) ?? "" }))
    .filter((l) => isOpalCourseList(l.url))
    .map((l) => ({ ...l, short: courses.find((c) => c.code === l.code)?.short ?? l.code }));
  return (
    <OpalReceive
      courses={lists}
      have={(have ?? []).map((h) => `${h.course_code}-${h.n}`)}
      mine={courses.map((c) => ({ code: c.code, short: c.short, files: c.assignments.filter((a) => a.type === "file").map((a) => a.n) }))}
      owner={!!me?.is_admin}
    />
  );
}
