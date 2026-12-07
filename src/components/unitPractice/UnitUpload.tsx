"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignmentUploadUrl, attachUnitSolution } from "@/app/act";
import { ASSIGNMENT_FILE_MAX } from "@/lib/assignmentFiles";

/**
 * One PDF for several questions of the unit (a single Notability note for the whole unit). Each
 * checked question is sent to tonight's review with this file; the review finds each question by its
 * "שאלה N" heading.
 */
export function UnitUpload({
  unitId,
  course,
  questions,
}: {
  unitId: string;
  course: string;
  questions: { id: string; n: number; title: string }[];
}) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(questions.map((q) => q.id)));
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function upload(f: File | undefined) {
    if (!f) return;
    setErr(null);
    setDone(null);
    if (!chosen.size) return setErr("בחרו לפחות שאלה אחת שהקובץ מכסה");
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") return setErr("מעלים את הפתרון כקובץ PDF");
    if (f.size > ASSIGNMENT_FILE_MAX) return setErr("הקובץ גדול מ־50MB");
    start(async () => {
      try {
        const { path, url } = await assignmentUploadUrl(course, f.name, f.size);
        const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/pdf", "x-upsert": "true" }, body: f });
        if (!r.ok) throw new Error("ההעלאה נכשלה. בדקו את החיבור ונסו שוב.");
        await attachUnitSolution(unitId, [...chosen], { path, name: f.name });
        setDone(`נשלח לבדיקה הלילה: ${chosen.size} שאלות`);
        router.refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  return (
    <section className="space-y-3 rounded-2xl border border-rule-strong p-5">
      <h3 className="font-display text-xl">פתרון אחד ליחידה</h3>
      <p className="text-sm text-ink-soft">
        פתק אחד ב־Notability לכל השאלות? מייצאים אותו כ־PDF ומעלים כאן. כדאי לכתוב &quot;שאלה 1&quot;, &quot;שאלה 2&quot;… בראש כל שאלה, כדי שהבדיקה תמצא אותה.
      </p>
      <div className="flex flex-wrap gap-2">
        {questions.map((q) => (
          <label key={q.id} className="chip cursor-pointer" aria-pressed={chosen.has(q.id)}>
            <input
              type="checkbox"
              className="sr-only"
              checked={chosen.has(q.id)}
              onChange={(e) =>
                setChosen((s) => {
                  const next = new Set(s);
                  if (e.target.checked) next.add(q.id);
                  else next.delete(q.id);
                  return next;
                })
              }
            />
            שאלה {q.n}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className={`btn-primary cursor-pointer ${pending ? "pointer-events-none opacity-60" : ""}`}>
          העלאת PDF של היחידה
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            disabled={pending}
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {pending && <span className="text-sm text-ink-soft">מעלים…</span>}
        {done && <span className="text-sm text-ok">{done}</span>}
      </div>
      {err && <p className="text-bad">{err}</p>}
    </section>
  );
}
