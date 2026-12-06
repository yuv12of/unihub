"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Tex } from "@/components/Tex";
import { requestReview, resolveReviewComment } from "@/app/act";
import { reviewLabel, reviewNoteName } from "@/lib/unitPractice/progress";
import type { ReviewView } from "@/lib/unitPracticeData";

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

      {review ? (
        <p className="text-sm">
          <span className={review.status === "failed" ? "text-bad" : review.status === "done" ? "text-ok" : "text-ink-soft"}>{reviewLabel(review)}</span>
          {review.status === "pending" && !review.note_id && " — הבדיקה תרוץ בלילה אחרי שהפתק יסתנכרן."}
          {review.error && <span className="text-bad"> · {review.error}</span>}
        </p>
      ) : canRequest ? (
        <button className="btn" disabled={pending} onClick={ask}>
          לבדיקה הלילה
        </button>
      ) : (
        <p className="text-xs text-ink-soft">הבדיקה הלילית זמינה כרגע רק לבעל האתר.</p>
      )}
      {review?.status === "failed" && canRequest && (
        <button className="btn" disabled={pending} onClick={ask}>
          לנסות שוב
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
                <input type="checkbox" checked={c.resolved} onChange={(e) => tick(c.id, e.target.checked)} />
                טופל
              </label>
            )}
          </div>
          <Tex src={c.comment} />
          {c.fix && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-ink-soft">איך לתקן</summary>
              <div className="mt-2">
                <Tex src={c.fix} />
              </div>
            </details>
          )}
        </div>
      ))}
      {err && <p className="text-bad">{err}</p>}
    </div>
  );
}
