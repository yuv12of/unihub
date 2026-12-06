"use client";
import { useState, useTransition } from "react";
import { Tex } from "@/components/Tex";
import { answerKnowledge, startKnowledgeRun } from "@/app/act";
import type { ItemView } from "@/lib/unitPracticeData";

type Shown = { correct: boolean } | null;

/**
 * The unit's knowledge check: one item at a time. Multiple choice and true/false are checked at
 * once; recall items are written (here or on paper), then the model answer is revealed and marked
 * honestly. A run counts only when every item is answered.
 */
export function KnowledgeCheck({
  unitId,
  items,
  passPct,
  lastPct,
  passed,
  missed,
  chapterHref,
}: {
  unitId: string;
  items: ItemView[];
  passPct: number;
  lastPct: number | null;
  passed: boolean;
  missed: number;
  chapterHref: string | null;
}) {
  const [runId, setRunId] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState<Shown>(null);
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState<number | boolean | null>(null);
  const [result, setResult] = useState<{ total: number; correct: number } | null>(null);
  const [given, setGiven] = useState<Record<string, boolean>>({});
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const item = items[i];

  function begin() {
    setErr(null);
    start(async () => {
      try {
        const r = await startKnowledgeRun(unitId);
        setRunId(r.runId);
        setI(0);
        setGiven({});
        setResult(null);
        reset();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  function reset() {
    setShown(null);
    setRevealed(false);
    setDraft("");
    setPicked(null);
  }

  function answer(correct: boolean) {
    if (!runId || shown) return;
    setShown({ correct });
    setGiven((g) => ({ ...g, [item.id]: correct }));
    start(async () => {
      try {
        const r = await answerKnowledge(runId, item.id, correct);
        if (r.done) setResult({ total: r.total, correct: r.correct });
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  function next() {
    reset();
    setI((n) => n + 1);
  }

  if (!runId) {
    return (
      <div className="max-w-2xl space-y-4">
        <p className="text-ink-soft">
          {items.length} פריטים: הגדרות, משפטים ותנאיהם, וטעויות נפוצות. צריך {passPct}% כדי לפתוח את השאלות.
          {missed > 0 && ` ${missed} שפספסת בפעם הקודמת יופיעו ראשונים.`}
        </p>
        {lastPct != null && (
          <p className={passed ? "text-ok" : "text-bad"}>
            בפעם האחרונה: {lastPct}% {passed ? "— עברת, השאלות פתוחות." : "— עוד לא מספיק."}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={begin} disabled={pending || !items.length}>
            {lastPct == null ? "להתחיל את בדיקת הידע" : "בדיקה חוזרת"}
          </button>
          {chapterHref && (
            <a className="btn" href={chapterHref}>
              לקרוא שוב את היחידה
            </a>
          )}
        </div>
        {err && <p className="text-bad">{err}</p>}
      </div>
    );
  }

  /** Sends every answer of this sitting again (idempotent); the last one completes the run. */
  function resave() {
    if (!runId) return;
    setErr(null);
    start(async () => {
      try {
        for (const it of items) {
          if (!(it.id in given)) continue;
          const r = await answerKnowledge(runId, it.id, given[it.id]);
          if (r.done) setResult({ total: r.total, correct: r.correct });
        }
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  // The score is shown only as the server recorded it, so a failed save never looks like a pass.
  if (!result && i >= items.length) {
    return (
      <div className="max-w-2xl space-y-4">
        <p className="text-bad">{pending ? "שומרים את הסבב…" : "הסבב עוד לא נשמר, ולכן הוא לא נספר."}</p>
        {!pending && (
          <button className="btn-primary" onClick={resave}>
            לשמור שוב
          </button>
        )}
        {err && <p className="text-bad">{err}</p>}
      </div>
    );
  }

  if (result) {
    const total = result.total;
    const correct = result.correct;
    const pct = Math.round((100 * correct) / Math.max(1, total));
    const ok = pct >= passPct;
    return (
      <div className="max-w-2xl space-y-4">
        <p className="font-display text-3xl tabular-nums">
          {correct}/{total} · {pct}%
        </p>
        <p className={ok ? "text-ok" : "text-bad"}>
          {ok ? "עברת. השאלות של היחידה פתוחות." : `צריך ${passPct}%. כדאי לחזור על מה שפספסת ולנסות שוב — הפריטים שפספסת יופיעו ראשונים.`}
        </p>
        <div className="flex flex-wrap gap-2">
          {ok ? (
            <button
              className="btn-primary"
              onClick={() => {
                location.hash = "questions";
                location.reload();
              }}
            >
              לשאלות
            </button>
          ) : (
            <button className="btn-primary" onClick={() => location.reload()}>
              סבב חדש
            </button>
          )}
          {chapterHref && (
            <a className="btn" href={chapterHref}>
              לקרוא שוב
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-center justify-between text-sm text-ink-soft">
        <span className="tabular-nums">
          {i + 1} / {items.length}
        </span>
        <span>{item.kind === "mcq" ? "בחירה" : item.kind === "truefalse" ? "נכון / לא נכון" : "לנסח בעצמך"}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-rule">
        <div className="h-full bg-ink transition-all" style={{ width: `${(100 * i) / items.length}%` }} />
      </div>
      <div className="rounded-xl border border-rule bg-surface p-5">
        <Tex src={item.prompt} />
        {item.ref && <p className="mt-2 text-xs text-ink-soft">{item.ref}</p>}
      </div>

      {item.kind === "mcq" && (
        <div className="grid gap-2">
          {(item.options ?? []).map((o, k) => {
            const isAnswer = k === item.answer;
            const tone = shown ? (isAnswer ? "border-ok" : picked === k ? "border-bad" : "opacity-60") : "";
            return (
              <button
                key={k}
                disabled={!!shown}
                onClick={() => {
                  setPicked(k);
                  answer(isAnswer);
                }}
                className={`rounded-xl border border-rule p-3 text-start hover:border-ink ${tone}`}
              >
                <Tex src={o} inline />
              </button>
            );
          })}
        </div>
      )}

      {item.kind === "truefalse" && (
        <div className="flex gap-2">
          {[true, false].map((v) => {
            const tone = shown ? (v === item.answer ? "border-ok" : picked === v ? "border-bad" : "opacity-60") : "";
            return (
              <button
                key={String(v)}
                disabled={!!shown}
                onClick={() => {
                  setPicked(v);
                  answer(v === item.answer);
                }}
                className={`btn flex-1 ${tone}`}
              >
                {v ? "נכון" : "לא נכון"}
              </button>
            );
          })}
        </div>
      )}

      {item.kind === "recall" && (
        <div className="space-y-3">
          {!revealed ? (
            <>
              <textarea
                dir="rtl"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={4}
                placeholder="לכתוב כאן או על דף — בלי להציץ"
                className="w-full rounded-xl border border-rule bg-surface p-3"
                style={{ unicodeBidi: "plaintext" }}
              />
              <button className="btn-primary" onClick={() => setRevealed(true)}>
                הצג תשובה
              </button>
            </>
          ) : (
            <>
              <div className="rounded-xl border border-rule-strong p-4">
                <p className="mb-1 text-xs text-ink-soft">תשובה לדוגמה</p>
                <Tex src={String(item.answer)} />
              </div>
              {!shown && (
                <div className="flex gap-2">
                  <button className="btn flex-1" onClick={() => answer(true)}>
                    ידעתי — כולל כל התנאים
                  </button>
                  <button className="btn flex-1" onClick={() => answer(false)}>
                    לא ידעתי / חסר משהו
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {shown && (
        <div className={`rounded-xl border p-4 ${shown.correct ? "border-ok" : "border-bad"}`}>
          <p className={`mb-1 font-medium ${shown.correct ? "text-ok" : "text-bad"}`}>{shown.correct ? "נכון" : "לא בדיוק"}</p>
          <Tex src={item.explanation} />
          <button className="btn-primary mt-3" onClick={next} disabled={pending && i === items.length - 1}>
            {i === items.length - 1 ? "לסיכום" : "הבא"}
          </button>
        </div>
      )}
      {err && <p className="text-bad">{err}</p>}
    </div>
  );
}
