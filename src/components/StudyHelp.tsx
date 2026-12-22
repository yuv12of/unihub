"use client";

import { useEffect, useState } from "react";
import { getHints, getMistakeLog, retryHints, revealHint } from "@/app/act";
import type { Hints as HintsData } from "@/app/studyToolActions";
import { Icon } from "@/components/Icon";
import { MathText } from "@/components/MathText";
import { HINT_NAMES, comparePart, partTitle, splitPart, type HintPart } from "@/lib/studyTools";
import type { MistakeLine } from "@/lib/checked";
import { Spinner } from "@/components/ui/spinner";
import { WHEN_LABEL } from "@/lib/ai/policy";

const message = (e: unknown) => (e instanceof Error ? e.message : "משהו השתבש, נסו שוב");

/**
 * Graduated hints: for each part of the assignment, one nudge at a time. The next one opens only
 * when I ask for it, and every opening is remembered: the parts where I needed hints are the list
 * to go over before the exam.
 */
export function Hints({ code, n, label }: { code: string; n: string; label: string }) {
  const [data, setData] = useState<HintsData | null>(null);
  const [log, setLog] = useState<MistakeLine[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let live = true;
    getHints(code, n).then(
      (d) => live && setData(d),
      (e) => live && setErr(message(e)),
    );
    getMistakeLog(code).then(
      (l) => live && setLog(l),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [code, n]);

  // Asked, and Claude can answer now: start it, then look for the result every few seconds.
  // Closing the tab loses nothing: the request is saved and the hints wait here.
  const runId = data?.when === "now" && !data.parts.length ? data.requestId : null;
  useEffect(() => {
    if (!runId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const until = Date.now() + 5 * 60_000;
    void fetch("/api/ai/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: runId }) }).catch(() => {});
    const look = async () => {
      const d = await getHints(code, n, runId).catch(() => null);
      if (!live) return;
      if (d) setData(d);
      if (Date.now() < until) timer = setTimeout(() => void look(), 5000);
      else setSlow(true);
    };
    timer = setTimeout(() => void look(), 5000);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [runId, code, n]);

  const open = async (part: string) => {
    setErr(null);
    setBusy(part);
    try {
      const next = await revealHint(code, n, part);
      setData((d) => d && { ...d, parts: d.parts.map((p) => (p.part === part ? next : p)) });
      setLog(await getMistakeLog(code).catch(() => log));
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(null);
    }
  };

  const parts = [...(data?.parts ?? [])].sort((a, b) => comparePart(a.part, b.part));
  const questions = [...new Set(parts.map((p) => splitPart(p.part).q))];
  const elsewhere = log.filter((l) => l.n !== n);

  return (
    <div className="space-y-6">
      <section aria-labelledby="hints-h" className="space-y-3">
        <div>
          <h3 id="hints-h" className="font-medium">
            רמזים ל{label}
          </h3>
          <p className="mt-1 text-sm text-ink-soft">רמז אחד בכל פעם, מהעדין לישיר. אף רמז לא כותב את הפתרון.</p>
        </div>
        {err && (
          <p className="text-sm text-bad" role="alert">
            {err}
          </p>
        )}
        {!data && !err && <p className="text-sm text-ink-soft">טוען…</p>}
        {data && parts.length === 0 && data.error && (
          <div className="space-y-2 rounded-lg bg-bg p-3 text-sm">
            <p className="text-bad">הרמזים לא נכתבו: {data.error}</p>
            <button
              type="button"
              className="btn text-sm"
              disabled={busy != null}
              onClick={async () => {
                setBusy("retry");
                setErr(null);
                setSlow(false);
                try {
                  setData(await retryHints(code, n));
                } catch (e) {
                  setErr(message(e));
                } finally {
                  setBusy(null);
                }
              }}
            >
              לנסות שוב
            </button>
          </div>
        )}
        {data && parts.length === 0 && !data.error && (
          <p className="rounded-lg bg-bg p-3 text-sm text-ink-soft">
            {!data.available
              ? "רמזים נכתבים כרגע רק בחשבון הראשי של Unihub."
              : data.noSheet
                ? "למטלה הזו אין דף מטלה משלה ב־Unihub (רק חוברת של כל המטלות, או כלום), אז אין ממה לכתוב רמזים. מעלים את הדף בלשונית המטלות של הקורס."
                : data.requested
                  ? data.when === "now"
                    ? slow
                      ? "זה לוקח יותר מהרגיל. הבקשה שמורה, ותגיע התראה כשהרמזים יהיו מוכנים."
                      : (
                        <span className="inline-flex items-center gap-2" role="status">
                          <Spinner />
                          כותב רמזים. זה לוקח דקה או שתיים, ואפשר לסגור את הלשונית.
                        </span>
                      )
                    : `הרמזים למטלה הזו עוד לא נכתבו. הבקשה נרשמה, והם יחכו כאן ${WHEN_LABEL[data.when ?? "morning"]}.`
                  : "הרמזים למטלה הזו עוד לא נכתבו, והבקשה לא נרשמה. נסו לפתוח את הלשונית שוב."}
          </p>
        )}
        {questions.map((q) => (
          <div key={q} className="space-y-2">
            <h4 className="text-sm text-ink-soft">שאלה {q}</h4>
            <ul className="space-y-2">
              {parts
                .filter((p) => splitPart(p.part).q === q)
                .map((p) => (
                  <HintRow key={p.part} p={p} busy={busy === p.part} disabled={busy != null} onOpen={() => void open(p.part)} />
                ))}
            </ul>
          </div>
        ))}
        {data && parts.length > 0 && data.missing.length > 0 && (
          <p className="text-sm text-ink-soft">אין רמזים ל{data.missing.map(partTitle).join(", ")}: לא נכתב רמז שעובר את הבדיקה בלי לגלות את התשובה.</p>
        )}
      </section>

      {log.length > 0 && (
        <section aria-labelledby="hint-log-h" className="space-y-2 border-t border-rule pt-5">
          <h3 id="hint-log-h" className="font-medium">
            לחזור על זה לפני הבחינה
          </h3>
          <p className="text-sm text-ink-soft">קודם הסעיפים שבהם הבודק מצא טעות, ואחריהם הסעיפים שבהם נעזרתי ברמז (אלה שנדרשו הכי הרבה רמזים קודם).</p>
          <ul className="divide-y divide-rule text-sm">
            {log.map((l) => (
              <li key={`${l.source}:${l.n}:${l.part ?? ""}:${l.topic}`} className="flex items-baseline gap-2 py-2">
                <span className="min-w-0 flex-1">
                  מטלה {l.n}
                  {l.part ? `, ${partTitle(l.part)}` : ""}
                  {l.topic && (
                    <span className="block text-ink-soft">
                      <MathText text={l.topic} />
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-ink-soft">{l.hints ? `${l.hints.opened} מתוך ${l.hints.levels} רמזים` : "הערת הבודק"}</span>
              </li>
            ))}
          </ul>
          {elsewhere.length > 0 && <p className="text-xs text-ink-soft">כולל מטלות קודמות של הקורס בסמסטר הזה.</p>}
        </section>
      )}
    </div>
  );
}

function HintRow({ p, busy, disabled, onOpen }: { p: HintPart; busy: boolean; disabled: boolean; onOpen: () => void }) {
  const { label } = splitPart(p.part);
  const left = p.levels - p.open.length;
  return (
    <li className="rounded-xl border border-rule p-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-sm">
          <span className="font-medium">{label ? `סעיף ${label}` : "כל השאלה"}</span>
          {p.topic && <span className="text-ink-soft"> · {p.topic}</span>}
        </span>
        {left > 0 ? (
          <button type="button" onClick={onOpen} disabled={disabled} className="btn shrink-0 text-sm" aria-label={`${partTitle(p.part)}: ${p.open.length ? "רמז נוסף" : "רמז ראשון"}`}>
            <Icon name="bulb" className="size-4" />
            {busy ? "פותח…" : p.open.length ? `רמז נוסף (${p.open.length}/${p.levels})` : "רמז"}
          </button>
        ) : (
          <span className="shrink-0 text-xs text-ink-soft">כל הרמזים פתוחים</span>
        )}
      </div>
      {p.open.length > 0 && (
        <ol className="mt-3 space-y-2 text-sm" aria-live="polite">
          {p.open.map((t, i) => (
            <li key={i} className="rounded-lg bg-bg p-3 leading-relaxed">
              <span className="mb-1 block text-xs text-ink-soft">
                {i + 1}. {HINT_NAMES[i] ?? "רמז"}
              </span>
              <MathText text={t} />
            </li>
          ))}
        </ol>
      )}
      {left === 0 && p.levels > 0 && <p className="mt-2 text-xs text-ink-soft">עדיין תקוע? מסמנים את השאלה כ״תקוע״ במעקב, והיא תחכה למפגש ולשעת הטלפון.</p>}
    </li>
  );
}
