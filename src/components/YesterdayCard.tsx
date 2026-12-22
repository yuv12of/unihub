"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setSessionStatus } from "@/app/act";
import { Chevron, Icon } from "@/components/Icon";
import { SessionToggle } from "@/components/SessionToggle";

export type UnmarkedSession = { key: string; title: string; start: string; end: string; minutes: number; color: string; courseCode: string };

/** Yesterday's planned study that nobody marked: all of it in one tap, or one by one. */
export function YesterdayCard({ date, sessions }: { date: string; sessions: UnmarkedSession[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!sessions.length) return null;
  const one = sessions.length === 1;
  const all = () =>
    start(async () => {
      setError(null);
      try {
        for (const s of sessions) await setSessionStatus(s.key, "done", s.minutes);
      } catch (e) {
        setError((e as Error).message || "השמירה נכשלה. נסו שוב.");
      }
    });
  return (
    <section aria-labelledby="yesterday-title" className={`panel overflow-hidden ${pending ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
        <h2 id="yesterday-title" className="min-w-0 flex-1 text-sm font-semibold">
          {one ? "אתמול נשאר מפגש אחד לא מסומן" : `אתמול נשארו ${sessions.length} מפגשים לא מסומנים`}
        </h2>
        {!one && (
          <button type="button" className="btn" disabled={pending} onClick={all}>
            <Icon name="check" className="size-4" />
            למדתי הכול
          </button>
        )}
      </div>
      {error && (
        <p className="px-4 pb-3 text-sm text-bad sm:px-5" role="alert">
          {error}
        </p>
      )}
      <ul className="divide-y divide-rule border-t border-rule">
        {sessions.map((s) => (
          <li key={s.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-5">
            <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
            <span className="min-w-[60%] flex-1 text-sm sm:min-w-0">
              <span className="block">{s.title}</span>
              <bdi dir="ltr" className="text-xs tabular-nums text-ink-soft">
                {s.start}–{s.end}
              </bdi>
            </span>
            <SessionToggle sessionKey={s.key} minutes={s.minutes} title={s.title} courseCode={s.courseCode} past />
          </li>
        ))}
      </ul>
      <Link href={`/semester?d=${date}`} className="btn-ghost mx-2 my-1">
        לשינוי או מחיקה בלוח
        <Chevron dir="forward" />
      </Link>
    </section>
  );
}
