"use client";
import { Disclosure } from "@/components/Disclosure";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Tex } from "@/components/Tex";
import { assignmentUploadUrl, attachPracticeSolution, requestReview, resolveReviewComment } from "@/app/act";
import { ASSIGNMENT_FILE_MAX } from "@/lib/assignmentFiles";
import { reviewLabel, reviewNoteName } from "@/lib/unitPractice/progress";
import type { ReviewView } from "@/lib/unitPracticeData";
import { Checkbox } from "@/components/ui/checkbox";

const TAGS: Record<string, string> = {
  gap: "פער בהוכחה",
  notation: "כתיבה",
  citation: "ציטוט משפט",
  slip: "טעות חישוב",
  wrong: "שגוי",
  ok: "תקין",
};

/** The overnight review of one question: the note name to use, the status, and the comments. */
export function ReviewPanel({
  questionId,
  course,
  unit,
  n,
  review,
  canRequest,
}: {
  questionId: string;
  course: string;
  unit: number;
  n: number;
  review: ReviewView | null;
  canRequest: boolean;
}) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const name = review?.note_name ?? reviewNoteName(course, unit, n);

  function ask() {
    setErr(null);
    start(async () => {
      try {
        await requestReview(questionId);
        router.refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  /** Upload a PDF exported from Notability and attach it to tonight's review of this question. */
  function upload(f: File | undefined) {
    if (!f) return;
    setErr(null);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") return setErr("מעלים את הפתרון כקובץ PDF");
    if (f.size > ASSIGNMENT_FILE_MAX) return setErr("הקובץ גדול מ־50MB");
    start(async () => {
      try {
        const { path, url } = await assignmentUploadUrl(course, f.name, f.size);
        const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/pdf", "x-upsert": "true" }, body: f });
        if (!r.ok) throw new Error("ההעלאה נכשלה. בדקו את החיבור ונסו שוב.");
        await attachPracticeSolution(questionId, { path, name: f.name });
        router.refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  function tick(id: string, resolved: boolean) {
    start(async () => {
      try {
        await resolveReviewComment(id, resolved);
        router.refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ink-soft">שם הפתק ב-Notability:</span>
        <bdi className="rounded-md bg-rule/60 px-2 py-1">{name}</bdi>
        <button
          className="btn-ghost text-xs"
          onClick={() => {
            navigator.clipboard?.writeText(name).then(() => setCopied(true), () => {});
          }}
        >
          {copied ? "הועתק" : "העתקה"}
        </button>
      </div>

      {canRequest && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className={`btn cursor-pointer ${pending ? "pointer-events-none opacity-60" : ""}`}>
            {review?.solution && review.status === "pending" ? "להחליף את ה־PDF" : "העלאת פתרון (PDF)"}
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
          {pending && <span className="text-ink-soft">מעלים…</span>}
          {review?.solution &&
            (review.solution.url ? (
              <a className="underline" href={review.solution.url} target="_blank" rel="noreferrer">
                <bdi>{review.solution.name}</bdi>
              </a>
            ) : (
              <bdi className="text-ink-soft">{review.solution.name}</bdi>
            ))}
          {!review?.solution && <span className="text-xs text-ink-soft">ייצוא מ־Notability כ־PDF. מחליף את הצורך בשם הפתק.</span>}
        </div>
      )}

      {review ? (
        <p className="text-sm">
          <span className={review.status === "failed" ? "text-bad" : review.status === "done" ? "text-ok" : "text-ink-soft"}>{reviewLabel(review)}</span>
          {review.status === "pending" && !review.note_id && !review.solution && " — הבדיקה תרוץ בלילה אחרי שהפתק יסתנכרן, או אחרי העלאת PDF."}
          {review.error && <span className="text-bad"> · {review.error}</span>}
        </p>
      ) : canRequest ? (
        <button className="btn" disabled={pending} onClick={ask}>
          לבדיקה הלילה
        </button>
      ) : (
        <p className="text-xs text-ink-soft">הבדיקה הלילית זמינה כרגע רק לבעל האתר.</p>
      )}
      {(review?.status === "failed" || review?.status === "done") && canRequest && (
        <button className="btn" disabled={pending} onClick={ask}>
          {review.status === "failed" ? "לנסות שוב" : "בדיקה חוזרת"}
        </button>
      )}

      {review?.summary && (
        <div className="rounded-xl border border-rule p-3">
          <Tex src={review.summary} />
        </div>
      )}
      {review?.comments.map((c) => (
        <div key={c.id} className={`rounded-xl border p-3 ${c.resolved ? "border-rule opacity-60" : c.tag === "ok" ? "border-ok" : "border-bad"}`}>
          <div className="mb-1 flex items-center gap-2 text-xs text-ink-soft">
            {c.part_label && <span>סעיף {c.part_label}</span>}
            <span>{TAGS[c.tag] ?? c.tag}</span>
            {c.tag !== "ok" && (
              <label className="ms-auto flex items-center gap-1">
                <Checkbox checked={c.resolved} onCheckedChange={(on) => tick(c.id, on === true)} />
                טופל
              </label>
            )}
          </div>
          <Tex src={c.comment} />
          {c.fix && (
            <Disclosure chevron className="mt-2 text-sm" summaryClassName="text-ink-soft" summary={<>איך לתקן</>}>
              <div className="mt-2">
                <Tex src={c.fix} />
              </div>
            </Disclosure>
          )}
        </div>
      ))}
      {err && <p className="text-bad">{err}</p>}
    </div>
  );
}
