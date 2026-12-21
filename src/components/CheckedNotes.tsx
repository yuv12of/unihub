"use client";

import { useEffect, useRef, useState } from "react";
import { assignmentUploadUrl, attachCheckedFile, getChecked, retryChecked, setCheckedUnderstood } from "@/app/act";
import { ASSIGNMENT_FILE_MAX } from "@/lib/assignmentFiles";
import type { CheckedNote, CheckedState, NoteKind } from "@/lib/checked";
import { comparePart, partTitle } from "@/lib/studyTools";
import { Icon } from "@/components/Icon";
import { MathText } from "@/components/MathText";
import { Checkbox } from "@/components/ui/checkbox";

const message = (e: unknown) => (e instanceof Error ? e.message : "משהו השתבש, נסו שוב");
const KIND_LABEL: Record<NoteKind, string> = { mistake: "טעות", missing: "חסר", presentation: "הצגה", praise: "מחמאה" };
const isMistake = (k: NoteKind) => k === "mistake" || k === "missing";

async function put(url: string, file: File) {
  const r = await fetch(url, { method: "PUT", headers: { "Content-Type": file.type || "application/pdf", "x-upsert": "true" }, body: file });
  if (!r.ok) throw new Error("ההעלאה נכשלה. בדקו את החיבור ונסו שוב.");
}

/** Notes grouped by part, in the sheet's order; notes about the whole assignment last. */
function groups(notes: CheckedNote[]): { part: string | null; notes: CheckedNote[] }[] {
  const parts = [...new Set(notes.map((x) => x.part))].sort((a, b) => (a === null ? 1 : b === null ? -1 : comparePart(a, b)));
  return parts.map((part) => ({ part, notes: notes.filter((x) => x.part === part) }));
}

/**
 * The tutor's notes on my checked assignment, question by question (lib/checked). The checked PDF comes
 * in from the bookmark, the Shortcut, or an upload here; it is read overnight. Each mistake has the
 * tutor's words, my line, the points, and a short "what to learn" from Claude, kept apart.
 */
export function CheckedNotes({ code, n, label }: { code: string; n: string; label: string }) {
  const [state, setState] = useState<CheckedState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    getChecked(code, n).then(
      (d) => live && setState(d),
      (e) => live && setErr(message(e)),
    );
    return () => {
      live = false;
    };
  }, [code, n]);

  const send = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.pdf$/i.test(f.name)) return setErr("מעלים את המטלה הבדוקה כקובץ PDF.");
    if (f.size > ASSIGNMENT_FILE_MAX) return setErr("הקובץ גדול מ־50MB");
    setErr(null);
    setPending(true);
    try {
      const { path, url } = await assignmentUploadUrl(code, f.name, f.size);
      await put(url, f);
      setState(await attachCheckedFile(code, n, { path, name: f.name }));
    } catch (e) {
      setErr(message(e));
    } finally {
      setPending(false);
    }
  };
  const retry = async () => {
    setErr(null);
    setPending(true);
    try {
      setState(await retryChecked(code, n));
    } catch (e) {
      setErr(message(e));
    } finally {
      setPending(false);
    }
  };
  const tick = async (id: string, understood: boolean) => {
    const before = state;
    setState((s) => s && { ...s, notes: s.notes.map((x) => (x.id === id ? { ...x, understood } : x)) });
    try {
      await setCheckedUnderstood(id, understood);
    } catch (e) {
      setState(before);
      setErr(message(e));
    }
  };

  const upload = (text: string, primary = false) => (
    <button type="button" className={primary ? "btn-primary" : "btn text-sm"} onClick={() => input.current?.click()} disabled={pending}>
      <Icon name="clip" className="size-4" />
      {pending ? "מעלה…" : text}
    </button>
  );
  const fetchHere = (primary: boolean) =>
    state && (
      <div className="flex flex-wrap gap-2">
        <a href={state.ouUrl} target="_blank" rel="noopener noreferrer" className={primary ? "btn-primary" : "btn text-sm"}>
          לפתוח את מערכת המטלות
        </a>
        {upload("להעלות את הקובץ הבדוק")}
      </div>
    );
  const mistakes = state?.notes.filter((x) => isMistake(x.kind)) ?? [];
  const questions = new Set(mistakes.map((x) => x.part?.match(/^\d+/)?.[0] ?? "").filter(Boolean));

  return (
    <section aria-labelledby="checked-h" className="space-y-3">
      <div>
        <h3 id="checked-h" className="font-medium">
          הערות הבודק ב{label}
          {state?.grade != null && <span className="ms-2 text-sm tabular-nums text-ink-soft">ציון {state.grade}</span>}
        </h3>
        <p className="mt-1 text-sm text-ink-soft">מה הבודק כתב, שאלה אחר שאלה, ומה כדאי לקחת מזה לבחינה.</p>
        {!!state?.parts.length && (
          <ul className="mt-2 flex flex-wrap gap-1.5 text-xs" aria-label="מרכיבי הציון">
            {state.parts.map((p) => (
              <li key={p.name} className="rounded-full bg-bg px-2 py-0.5 tabular-nums">
                {p.name}: {p.points} נק׳
              </li>
            ))}
          </ul>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept=".pdf,application/pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          void send(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {err && (
        <p className="text-sm text-bad" role="alert">
          {err}
        </p>
      )}
      {!state && !err && <p className="text-sm text-ink-soft">טוען…</p>}
      {state && !state.available && <p className="rounded-lg bg-bg p-3 text-sm text-ink-soft">קריאת המטלה הבדוקה זמינה כרגע רק בחשבון הראשי של Unihub.</p>}

      {state?.available && state.status === null && (
        <div className="space-y-2 rounded-lg bg-bg p-3 text-sm">
          <p>עוד לא נבדק. כשיגיע מייל שהמטלה נבדקה, תגיע גם התראה להביא את הקובץ הבדוק.</p>
          {upload("כבר יש לי את הקובץ הבדוק")}
        </div>
      )}

      {state?.available && state.status === "waiting_file" && (
        <div className="space-y-3 rounded-lg bg-bg p-3 text-sm">
          <p>
            המטלה נבדקה. כדי לקרוא את ההערות צריך את הקובץ הבדוק: באופל לוחצים על הסימנייה <b>Unihub</b> (בכל דף, היא עוברת על כל הקורסים), או מורידים
            את הקובץ ומשתפים אותו ל־<b>Unihub ממ״ן בדוק</b>.
          </p>
          {fetchHere(true)}
        </div>
      )}

      {state?.status === "pending" && (
        <div className="space-y-2 rounded-lg bg-bg p-3 text-sm">
          <p>
            <Icon name="timer" className="me-1.5 size-4" />
            {state.fileName ? (
              <>
                <bdi>{state.fileName}</bdi> התקבל.{" "}
              </>
            ) : null}
            ההערות יהיו מוכנות מחר בבוקר.
          </p>
          {upload("להחליף בקובץ אחר")}
        </div>
      )}

      {state?.status === "failed" && (
        <div className="space-y-2 rounded-lg bg-bg p-3 text-sm">
          <p className="text-bad">קריאת הקובץ לא הצליחה{state.error ? `: ${state.error}` : "."}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn text-sm" onClick={() => void retry()} disabled={pending}>
              לנסות שוב הלילה
            </button>
            {upload("להעלות קובץ אחר")}
          </div>
        </div>
      )}

      {state?.status === "done" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-medium">
              {mistakes.length
                ? `${questions.size || mistakes.length} ${questions.size === 1 ? "שאלה" : "שאלות"} עם הערות`
                : state.fileName
                  ? "אין הערות. כל הכבוד"
                  : "הבודק לא החזיר קובץ עם הערות, רק את הציון."}
            </span>
            {state.viewUrl && (
              <a href={state.viewUrl} target="_blank" rel="noopener noreferrer" className="text-xs underline">
                הקובץ הבדוק
              </a>
            )}
          </div>
          {groups(state.notes).map((g) => (
            <div key={g.part ?? "all"} className="space-y-2">
              <h4 className="text-sm text-ink-soft">{g.part ? partTitle(g.part) : "על המטלה כולה"}</h4>
              <ul className="space-y-2">
                {g.notes.map((x) => (
                  <li key={x.id} className={`rounded-xl border p-3 text-sm ${x.understood || !isMistake(x.kind) ? "border-rule" : "border-rule-strong"}`}>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs ${isMistake(x.kind) && !x.understood ? "hl font-medium" : "bg-bg text-ink-soft"}`}>{KIND_LABEL[x.kind]}</span>
                      {x.pointsLost != null && x.pointsLost > 0 && (
                        <span className="text-xs tabular-nums text-bad" dir="ltr">
                          -{x.pointsLost}
                        </span>
                      )}
                      {x.page != null && state.viewUrl && (
                        <a href={`${state.viewUrl}#page=${x.page}`} target="_blank" rel="noopener noreferrer" className="text-xs tabular-nums text-ink-soft underline">
                          עמוד {x.page}
                        </a>
                      )}
                      {isMistake(x.kind) && (
                        <label className="ms-auto flex min-h-8 items-center gap-1.5 text-xs text-ink-soft">
                          <Checkbox checked={x.understood} onCheckedChange={(on) => void tick(x.id, on === true)} />
                          הבנתי
                        </label>
                      )}
                    </div>
                    <p className="mt-2 leading-relaxed">
                      <span className="text-xs text-ink-soft">הבודק: </span>
                      <MathText text={x.tutorNote} />
                    </p>
                    {x.myLine && (
                      <blockquote className="mt-2 border-s-2 border-rule-strong ps-3 text-ink-soft">
                        <MathText text={x.myLine} />
                      </blockquote>
                    )}
                    {x.takeaway && (
                      <p className="mt-2 rounded-lg bg-bg p-2 leading-relaxed">
                        <span className="block text-xs text-ink-soft">מה ללמוד מזה (Claude)</span>
                        <MathText text={x.takeaway} />
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="flex flex-wrap gap-2 border-t border-rule pt-3">
            <a href={state.ouUrl} target="_blank" rel="noopener noreferrer" className="btn text-sm">
              באופל
            </a>
            {upload(state.fileName ? "לקרוא שוב מקובץ אחר" : "להעלות קובץ בדוק")}
          </div>
        </div>
      )}
    </section>
  );
}
