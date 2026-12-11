import { Suspense } from "react";
import { connection } from "next/server";
import { CheckedReceive } from "@/components/CheckedReceive";
import { supabaseEnabled } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getCourses } from "@/lib/userdata";
import { semester, typeLabel } from "@/lib/semester";

/** Where the bookmark hands over the tutor's checked PDF from the assignment system (lib/checked). */
export default function ReceivePage() {
  return (
    <>
      <h1 className="font-display text-4xl">מטלה בדוקה</h1>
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
  const [{ data: me }, { data: waiting }, courses] = await Promise.all([
    sb.from("profiles").select("is_admin").maybeSingle(),
    sb.from("checked_assignments").select("course_code, n").match({ semester: semester.semester, status: "waiting_file" }),
    getCourses(),
  ]);
  if (!me?.is_admin) return <p className="panel mt-6 p-5 text-ink-soft">קריאת המטלה הבדוקה זמינה כרגע רק בחשבון הראשי של Unihub.</p>;
  const files = courses.flatMap((c) =>
    c.assignments.filter((a) => a.type === "file").map((a) => ({ code: c.code, n: a.n, label: `${typeLabel.file} ${a.n} ב${c.short}` })),
  );
  return <CheckedReceive files={files} waiting={(waiting ?? []).map((w) => ({ course_code: w.course_code as string, n: w.n as string }))} />;
}
