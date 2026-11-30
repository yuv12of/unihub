"use client";

import { useCallback, useEffect, useState } from "react";
import { getFocusProgress, setQuestionState, toggleCheck } from "@/app/act";
import type { FocusProgress } from "@/app/studyToolActions";
import { QuestionStatus, Questions } from "@/components/assignments/AssignmentBoard";
import { PartsBar, paceWord } from "@/components/assignments/Glance";
import { israelNow } from "@/components/PaceChart";
import { NoParts, PartsGrid, partsState, type Change } from "@/components/SubmitCheck";
import type { QStatus } from "@/lib/tracker";

const daysText = (d: number) => (d < 0 ? "המועד עבר" : d === 0 ? "להגשה היום" : d === 1 ? "להגשה מחר" : `עוד ${d} ימים`);

/**
 * Where I am in the course's current assignment, inside the focus timer: the same parts and
 * question marks as on the assignment's own screen, without leaving the timer. `n` is the
 * assignment the session is about; without it, the next one due in the course.
 */
export function FocusAssignment({ courseCode, n, className = "" }: { courseCode: string | null; n: string | null; className?: string }) {
  const [data, setData] = useState<FocusProgress | null>(null);
  const load = useCallback(() => getFocusProgress({ courseCode, n }).catch(() => null), [courseCode, n]);

  useEffect(() => {
    let live = true;
    load().then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, [load]);

  if (!data) return null;
  // a new question list (the count was just set) starts the marks afresh
  return <Progress key={`${data.code}:${data.n}:${data.questions.length}`} data={data} className={className} reload={() => load().then((d) => d && setData(d))} />;
}

function Progress({ data, className, reload }: { data: FocusProgress; className: string; reload: () => Promise<unknown> }) {
  const [checks, setChecks] = useState(data.checks);
  const [qs, setQs] = useState(data.questions);
  const [pending, setPending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [now] = useState(israelNow);

  /** Shows the change at once; puts it back when saving fails. */
  const save = async (apply: () => void, undo: () => void, fn: () => Promise<unknown>) => {
    setErr(null);
    setPending(true);
    apply();
    try {
      await fn();
    } catch (e) {
      undo();
      setErr(e instanceof Error ? e.message : "לא נשמר");
    } finally {
      setPending(false);
    }
  };
  const toggle = (changes: Change[]) => {
    const before = checks;
    const after = changes.reduce((s, c) => (c.done ? [...s.filter((x) => x !== c.item), c.item] : s.filter((x) => x !== c.item)), checks);
    void save(
      () => setChecks(after),
      () => setChecks(before),
      async () => {
        let list = after;
        for (const c of changes) list = await toggleCheck({ code: data.code, n: data.n, item: c.item, done: c.done });
        setChecks(list);
      },
    );
  };
  const setQ = (q: number, status: QStatus) => {
    const before = qs;
    void save(
      () => setQs(qs.map((x) => (x.q === q ? { ...x, status } : x))),
      () => setQs(before),
      () => setQuestionState({ code: data.code, n: data.n, q, status }),
    );
  };

  const parts = partsState(data.state, checks);
  const total = parts.items.length;
  const groups = data.state?.questions.map((q) => ({ q: q.q, keys: q.items.map((i) => i.key) })) ?? [];
  const word = paceWord(parts.doneParts, total, data.window, now);
  const doneQs = qs.filter((x) => x.status === "done").length;

  return (
    <section aria-labelledby="focus-assignment-h" className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 id="focus-assignment-h" className="font-medium">
          איפה אני ב{data.label}
        </h3>
        <span className="text-sm text-ink-soft tabular-nums">
          עד {data.dueLabel} · {daysText(data.daysLeft)}
        </span>
      </div>

      {total > 0 ? (
        <div className="mt-2 flex items-center gap-3">
          <PartsBar groups={groups} answered={parts.answered} color={data.color} />
          <span className="shrink-0 text-xs tabular-nums text-ink-soft">
            {parts.doneParts}/{total} סעיפים
          </span>
          {word && <span className={`shrink-0 text-xs ${word.behind ? "hl font-medium" : "text-ink-soft"}`}>{word.text}</span>}
        </div>
      ) : (
        qs.length > 0 && (
          <p className="mt-1 text-xs tabular-nums text-ink-soft">
            {doneQs}/{qs.length} שאלות
          </p>
        )
      )}

      <div className="mt-3 space-y-2">
        {data.state?.sheet === "ok" ? (
          <PartsGrid
            data={data.state}
            parts={parts}
            color={data.color}
            editable
            pending={pending}
            onToggle={toggle}
            questionLabel={(q, points) => <QuestionStatus q={q} points={points} status={qs.find((x) => x.q === q)?.status ?? "todo"} editable onChange={(s) => setQ(q, s)} />}
          />
        ) : (
          <>
            {data.state && <NoParts data={data.state} />}
            <Questions code={data.code} n={data.n} qs={qs} color={data.color} editable onChange={setQ} run={(fn) => void save(() => {}, () => {}, async () => { await fn(); await reload(); })} />
          </>
        )}
        {total > 0 && <p className="text-xs text-ink-soft">מסמנים סעיף כשיש לו תשובה. לחיצה על שם השאלה מסמנת ״בעבודה״ או ״תקוע״.</p>}
      </div>
      {err && (
        <p className="mt-2 text-sm text-bad" role="alert">
          {err}
        </p>
      )}
    </section>
  );
}
