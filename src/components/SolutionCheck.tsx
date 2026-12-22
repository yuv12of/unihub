"use client";

import { useEffect, useRef, useState } from "react";
import { assignmentUploadUrl, getProofReview, requestProofReview, setReviewCommentResolved } from "@/app/act";
import type { ProofReviewState } from "@/app/studyToolActions";
import { Icon } from "@/components/Icon";
import { MathText } from "@/components/MathText";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { WHEN_LABEL } from "@/lib/ai/policy";
import { ASSIGNMENT_FILE_MAX } from "@/lib/assignmentFiles";
import { STATE_LABEL, atStake } from "@/lib/solutionCheck";
import { TAG_LABEL, byPart, partTitle, reviewLine, splitPart, type ReviewComment } from "@/lib/studyTools";

const when = (iso: string) =>
  new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const message = (e: unknown) => (e instanceof Error ? e.message : "משהו השתבש, נסו שוב");

/** PUT to a signed upload link (the same headers the other uploads use). */
async function put(url: string, file: File) {
  const r = await fetch(url, { method: "PUT", headers: { "Content-Type": file.type || (/\.docx$/i.test(file.name) ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf"), "x-upsert": "true" }, body: file });
  if (!r.ok) throw new Error("ההעלאה נכשלה. בדקו את החיבור ונסו שוב.");
}

/**
 * Solution check: I upload my solution (a PDF from Notability, or a Word file) and get, usually within
 * minutes, a grade range, a list of what to fix (the most points first) and the state of every part.
 * A comment points at the line; it never writes the corrected one.
 */
export function ProofReviewPanel({ code, n, label }: { code: string; n: string; label: string }) {
  const [state, setState] = useState<ProofReviewState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [slow, setSlow] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    getProofReview(code, n).then(
      (d) => live && setState(d),
      (e) => live && setErr(message(e)),
    );
    return () => {
      live = false;
    };
  }, [code, n]);

  // Claude can answer now: start it, then look for the result every few seconds. A check that was
  // interrupted goes on from where it stopped. Closing the tab loses nothing: the request is saved.
  const runId = state?.ai?.when === "now" ? state.ai.requestId : null;
  useEffect(() => {
    if (!runId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const until = Date.now() + 12 * 60_000;
    const start = () => void fetch("/api/ai/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: runId }) }).catch(() => {});
    start();
    const look = async () => {
      const d = await getProofReview(code, n).catch(() => null);
      if (!live) return;
      if (d) setState(d);
      if (d?.ai?.resume) start();
      if (Date.now() < until) timer = setTimeout(() => void look(), 8000);
      else setSlow(true);
    };
    timer = setTimeout(() => void look(), 8000);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [runId, code, n]);

  /** The file I already saved as my submission, without uploading it again. */
  const sendSubmitted = async () => {
    setErr(null);
    setSlow(false);
    setPending(true);
    try {
      setState(await requestProofReview(code, n, null));
    } catch (e) {
      setErr(message(e));
    } finally {
      setPending(false);
    }
  };
  const send = async (f: File | undefined) => {
    if (!f) return;
    if (/\.doc$/i.test(f.name)) return setErr("זה קובץ Word ישן (doc). שומרים אותו ב־Word כ־docx או כ־PDF ומעלים שוב.");
    if (!/\.(pdf|docx)$/i.test(f.name)) return setErr("מעלים את הפתרון כקובץ PDF או Word.");
    if (f.size > ASSIGNMENT_FILE_MAX) return setErr("הקובץ גדול מ־50MB");
    setErr(null);
    setSlow(false);
    setPending(true);
    try {
      const { path, url } = await assignmentUploadUrl(code, f.name, f.size);
      await put(url, f);
      setState(await requestProofReview(code, n, { path, name: f.name }));
    } catch (e) {
      setErr(message(e));
    } finally {
      setPending(false);
    }
  };
  const tick = async (id: string, resolved: boolean) => {
    const before = state;
    setState((s) => s && s.review && { ...s, review: { ...s.review, comments: s.review.comments.map((c) => (c.id === id ? { ...c, resolved } : c)) } });
    try {
      await setReviewCommentResolved(id, resolved);
    } catch (e) {
      setState(before);
      setErr(message(e));
    }
  };

  const r = state?.review ?? null;
  const mine = state?.submitted ?? null;
  const submitted = (text: string, primary = false) =>
    mine?.ok && (
      <button type="button" className={`${primary ? "btn-primary" : "btn text-sm"} max-w-full`} onClick={() => void sendSubmitted()} disabled={pending}>
        <Icon name="check" className="size-4 shrink-0" />
        <span className="truncate">{pending ? "שולח…" : text}</span>
      </button>
    );
  const upload = (text: string, primary = false) => (
    <button type="button" className={primary ? "btn-primary" : "btn text-sm"} onClick={() => input.current?.click()} disabled={pending}>
      <Icon name="clip" className="size-4" />
      {pending ? "מעלה…" : text}
    </button>
  );
  return (
    <section aria-labelledby="review-h" className="space-y-3">
      <div>
        <h3 id="review-h" className="font-medium">
          בדיקת הפתרון ל{label}
        </h3>
        <p className="mt-1 text-sm text-ink-soft">הערכת ציון, רשימת תיקונים ומצב כל סעיף. ההערות מצביעות על הבעיה ולא כותבות את התיקון.</p>
      </div>
      <input
        ref={input}
        type="file"
        accept=".pdf,.docx,.doc,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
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
      {state && !state.available && <p className="rounded-lg bg-bg p-3 text-sm text-ink-soft">בדיקת פתרונות זמינה כרגע רק בחשבון הראשי של Unihub.</p>}

      {state?.available && !r && (
        <div className="space-y-2">
          {mine?.ok && (
            <p className="text-sm">
              הקובץ שהגשת: <bdi className="font-medium">{mine.name}</bdi>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {submitted("לבדוק את מה שהגשתי", true)}
            {upload(mine?.ok ? "קובץ אחר" : "העלאת הפתרון לבדיקה", !mine?.ok)}
          </div>
          {mine && !mine.ok && (
            <p className="text-xs text-ink-soft">
              את הקובץ שהגשת (<bdi>{mine.name}</bdi>) אי אפשר לבדוק. מעלים PDF או Word.
            </p>
          )}
          <p className="text-xs text-ink-soft">PDF מ־Notability או קובץ Word (docx). בדיקה לוקחת כמה דקות.</p>
        </div>
      )}

      {r?.status === "pending" && (
        <div className="space-y-2 rounded-lg bg-bg p-3 text-sm">
          <p>
            <Icon name="timer" className="me-1.5 size-4" />
            <bdi>{r.file}</bdi> הועלה {when(r.requestedAt)}.
          </p>
          {state?.ai?.when === "now" ? (
            slow ? (
              <p>זה לוקח יותר מהרגיל. הבקשה שמורה, ותגיע התראה כשהבדיקה תהיה מוכנה.</p>
            ) : (
              <p className="inline-flex items-center gap-2" role="status">
                <Spinner />
                בודק סעיף אחר סעיף. זה לוקח כמה דקות, ואפשר לסגור את הלשונית.
              </p>
            )
          ) : (
            <p>הבקשה נרשמה, והתוצאה תחכה כאן {WHEN_LABEL[state?.ai?.when ?? "morning"]}.</p>
          )}
          {r.stale && <p className="text-ink-soft">הפתרון ב־Notability השתנה מאז ההעלאה.</p>}
          <div className="flex flex-wrap gap-2">
            {state?.ai?.when !== "now" && submitted("לנסות שוב עם מה שהגשתי")}
            {upload("להחליף בגרסה חדשה")}
          </div>
        </div>
      )}

      {r?.status === "failed" && (
        <div className="space-y-2 rounded-lg bg-bg p-3 text-sm">
          <p className="text-bad">הבדיקה לא הצליחה{r.error ? `: ${r.error}` : "."}</p>
          <div className="flex flex-wrap gap-2">
            {submitted("לבדוק את מה שהגשתי")}
            {upload("להעלות שוב")}
          </div>
        </div>
      )}

      {r?.status === "done" && (
        <div className="space-y-4">
          <p className="text-xs text-ink-soft">
            <bdi>{r.file}</bdi>
            {r.doneAt ? `, נבדק ${when(r.doneAt)}` : ""}
          </p>
          {state?.score ? <Score score={state.score} /> : <span className="text-sm font-medium">{reviewLine(r.comments)}</span>}
          {r.summary && !state?.score && (
            <p className="rounded-lg bg-bg p-3 text-sm leading-relaxed">
              <MathText text={r.summary} />
            </p>
          )}
          {state?.score ? (
            <>
              <FixList comments={r.comments} score={state.score} onTick={tick} />
              <PartStates score={state.score} />
            </>
          ) : (
            byPart(r.comments).map((g) => (
              <div key={g.part ?? "all"} className="space-y-2">
                <h4 className="text-sm text-ink-soft">{g.part ? partTitle(g.part) : "על הפתרון כולו"}</h4>
                <ul className="space-y-2">
                  {g.comments.map((c) => (
                    <Comment key={c.id} c={c} onTick={tick} />
                  ))}
                </ul>
              </div>
            ))
          )}
          <div className="space-y-2 border-t border-rule pt-3">
            {r.stale && <p className="text-sm">הפתרון ב־Notability השתנה מאז הקובץ שנבדק.</p>}
            <div className="flex flex-wrap gap-2">
              {submitted("לבדוק שוב את מה שהגשתי")}
              {upload("להעלות גרסה חדשה לבדיקה")}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

type ScoreData = NonNullable<ProofReviewState["score"]>;
const range = (e: { low: number; high: number }) => `${e.low}–${e.high}`;
const partList = (parts: string[]) => parts.map((p) => (splitPart(p).label ? p : `שאלה ${p}`)).join(", ");

/** The grade range, how sure it is, and what changed since the last check. */
function Score({ score: { estimate, before, rounds, grade } }: { score: ScoreData }) {
  return (
    <div className="space-y-1 rounded-xl bg-bg p-4">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-sm text-ink-soft">הערכת ציון</span>
        {estimate ? (
          <bdi dir="ltr" className="font-display text-3xl tabular-nums">
            {range(estimate)}
          </bdi>
        ) : (
          <span className="font-medium">אין, רוב הפתרון לא נקרא טוב מספיק</span>
        )}
        <span className="rounded-full border border-rule px-2 py-0.5 text-xs text-ink-soft">ניסיוני</span>
      </p>
      {grade != null && (
        <p className="text-sm">
          הציון שקיבלת: <span className="font-medium tabular-nums">{grade}</span>
        </p>
      )}
      {before && (
        <p className="text-sm text-ink-soft">
          בבדיקה הקודמת:{" "}
          <bdi dir="ltr" className="tabular-nums">
            {range(before)}
          </bdi>
        </p>
      )}
      {rounds && (rounds.fixed.length > 0 || rounds.open.length > 0 || rounds.fresh.length > 0) && (
        <p className="text-sm text-ink-soft">
          {[rounds.fixed.length && `תוקנו: ${partList(rounds.fixed)}`, rounds.open.length && `עדיין פתוחים: ${partList(rounds.open)}`, rounds.fresh.length && `חדשים: ${partList(rounds.fresh)}`].filter(Boolean).join(" · ")}
        </p>
      )}
      {estimate?.rough && <p className="text-xs text-ink-soft">הערכה גסה: בדף המטלה אין ניקוד לכל שאלה, אז כל הסעיפים נספרו שווה.</p>}
    </div>
  );
}

/** What to fix, the most points first. What only one look found comes after what both agreed on. */
function FixList({ comments, score, onTick }: { comments: ReviewComment[]; score: ScoreData; onTick: (id: string, on: boolean) => Promise<void> }) {
  const weight = new Map(score.parts.map((p) => [p.part, p.weight]));
  const stake = (c: ReviewComment) => atStake(weight.get(c.part ?? ""), c.lost);
  const sorted = [...comments].filter((c) => c.tag !== "ok").sort((a, b) => stake(b) - stake(a));
  const groups: [string, ReviewComment[]][] = [
    ["מה לתקן", sorted.filter((c) => c.sure)],
    ["כדאי לבדוק", sorted.filter((c) => !c.sure)],
  ];
  if (!sorted.length) return score.parts.every((p) => p.state === "right") ? <p className="text-sm">לא נמצאו בעיות.</p> : null;
  return groups
    .filter(([, list]) => list.length)
    .map(([title, list]) => (
      <div key={title} className="space-y-2">
        <h4 className="text-sm font-medium">
          {title} <span className="font-normal tabular-nums text-ink-soft">({list.filter((c) => !c.resolved).length})</span>
        </h4>
        {title === "כדאי לבדוק" && <p className="text-xs text-ink-soft">רק אחת משתי הבדיקות מצאה כאן משהו. ייתכן שהסעיף תקין.</p>}
        <ul className="space-y-2">
          {list.map((c) => (
            <Comment key={c.id} c={c} onTick={onTick} withPart points={score.estimate?.rough ? null : stake(c)} />
          ))}
        </ul>
      </div>
    ));
}

/** Every part and how it looks, right ones included. */
function PartStates({ score }: { score: ScoreData }) {
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-medium">כל הסעיפים</h4>
      <ul className="grid grid-cols-2 gap-x-4 text-sm">
        {score.parts.map((p) => (
          <li key={p.part} className="flex items-baseline justify-between gap-2 border-b border-rule py-1.5">
            <span>{splitPart(p.part).label ? p.part : `שאלה ${p.part}`}</span>
            <span className={p.state === "right" ? "text-ink-soft" : "font-medium"}>{STATE_LABEL[p.state]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Comment({ c, onTick, withPart = false, points = null }: { c: ReviewComment; onTick: (id: string, on: boolean) => Promise<void>; withPart?: boolean; points?: number | null }) {
  return (
    <li className={`rounded-xl border p-3 text-sm ${c.resolved ? "border-rule text-ink-soft" : c.tag === "ok" ? "border-rule" : "border-rule-strong"}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {withPart && c.part && <span className="font-medium">{partTitle(c.part)}</span>}
        <span className={`rounded-full px-2 py-0.5 text-xs ${c.tag === "ok" || c.resolved || !c.sure ? "bg-bg text-ink-soft" : "hl font-medium"}`}>{TAG_LABEL[c.tag]}</span>
        {c.page != null && <span className="text-xs tabular-nums text-ink-soft">עמ׳ {c.page}</span>}
        {!!points && <span className="text-xs tabular-nums text-ink-soft">{c.sure ? "כ־" : "עד "}{points} נק׳</span>}
        {c.tag !== "ok" && (
          <label className="ms-auto flex min-h-10 items-center gap-1.5 text-xs text-ink-soft">
            <Checkbox checked={c.resolved} onCheckedChange={(on) => void onTick(c.id, on === true)} />
            טופל
          </label>
        )}
      </div>
      {c.line && (
        <blockquote className="mt-2 border-s-2 border-rule-strong ps-3 text-ink-soft">
          <MathText text={c.line} />
        </blockquote>
      )}
      <p className={`mt-2 leading-relaxed ${c.resolved ? "line-through decoration-rule" : ""}`}>
        <MathText text={c.comment} />
      </p>
    </li>
  );
}
