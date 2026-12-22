"use client";

import { Toggle } from "@/components/ui/toggle";
import { useState, useTransition } from "react";
import { setSessionCut, setSessionMove } from "@/app/act";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import type { SessionCut } from "@/lib/planner";
import { duration } from "@/lib/time";

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const LENGTHS = [30, 45, 60, 90, 120];

export type EditorCourse = { code: string; short: string; color: string };

/**
 * Change one planned study session: another course, another day (up to two weeks from the planned
 * one), another time, another length; or put it back where the plan had it.
 * `sessionKey` is the key the plan gave the session (Session.moveKey ?? sessionKey(session)).
 */
export function SessionEditor({
  sessionKey,
  title,
  date: date0,
  start: start0,
  minutes: minutes0,
  moved,
  cut,
  onDelete,
  today,
  courseCode,
  courses = [],
  onClose,
  onDone,
}: {
  sessionKey: string;
  /** the course the session is for now */
  courseCode: string;
  /** the user's courses, to study another one in this slot */
  courses?: EditorCourse[];
  title: string;
  date: string;
  start: string;
  minutes: number;
  moved: boolean;
  /** what deleting this session removes from the plan (no delete button without it) */
  cut?: SessionCut;
  /** deletes it in the caller's way (with an undo); otherwise the editor does it */
  onDelete?: () => void;
  today: string;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const planned = sessionKey.slice(0, 10);
  const [, plannedKind, plannedCode] = sessionKey.split("|");
  const [code, setCode] = useState(courseCode);
  const swapped = code !== plannedCode;
  const short = (c: string) => courses.find((x) => x.code === c)?.short ?? c;
  const [date, setDate] = useState(date0);
  const [start, setStart] = useState(start0);
  const [minutes, setMinutes] = useState(minutes0);
  const [pending, run] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const end = start ? hhmm(Math.min(toMin(start) + minutes, 24 * 60)).replace("24:00", "00:00") : "";
  const tooLate = start ? toMin(start) + minutes > 24 * 60 : false;
  const go = (fn: () => Promise<void>, text: string) =>
    run(async () => {
      setError(null);
      try {
        await fn();
        onDone(text);
        onClose();
      } catch (e) {
        setError((e as Error).message || "השמירה נכשלה. נסו שוב.");
      }
    });

  const field = "rounded-lg border border-rule-strong bg-surface px-2 py-1.5";
  const min = today > addDays(planned, -13) ? today : addDays(planned, -13);
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title={title}>
      <form
        className={pending ? "opacity-70" : ""}
        onSubmit={(e) => {
          e.preventDefault();
          if (tooLate) return setError("המפגש צריך להסתיים עד חצות");
          go(
            () => setSessionMove(sessionKey, { date, start, minutes, code: swapped ? code : null }),
            code !== courseCode ? `המפגש עכשיו ב${short(code)}` : date !== date0 ? "המפגש הוזז ליום אחר" : "המפגש עודכן",
          );
        }}
      >
        <p className="text-sm text-ink-soft">
          {moved ? "המפגש הזה כבר הוזז ממקומו בתוכנית." : "מפגש לימוד מהתוכנית."} מפגשים אחרים שיחפפו באותו יום יזוזו לזמן הפנוי הבא.
        </p>

        <div className="mt-4 space-y-4 text-sm">
          {courses.length > 1 && (
            <fieldset>
              <legend className="mb-2 text-ink-soft">קורס</legend>
              <div className="flex flex-wrap items-center gap-1.5">
                {courses.map((c) => (
                  <Toggle variant="chip" key={c.code} pressed={code === c.code} onPressedChange={() => setCode(c.code)} className="gap-1.5 text-sm">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden />
                    {c.short}
                    {c.code === plannedCode && <span className="text-xs text-ink-soft">(בתוכנית)</span>}
                  </Toggle>
                ))}
              </div>
              {swapped && plannedKind !== "routine" && (
                <p className="mt-2 text-xs text-ink-soft">
                  המפגש הזה תוכנן כהכנה ל{plannedKind === "exam" ? "בחינה" : "מטלה"} ב{short(plannedCode)}. הזמן הזה לא יתוכנן מחדש, אז כדאי לוודא שנשאר מספיק זמן לפני המועד.
                </p>
              )}
            </fieldset>
          )}
          <label className="flex items-center gap-3">
            <Icon name="calendar" className="size-4 text-ink-soft" />
            <input type="date" required dir="ltr" value={date} min={min} max={addDays(planned, 13)} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="תאריך" className={field} />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Icon name="timer" className="size-4 text-ink-soft" />
            <input type="time" required step={300} dir="ltr" value={start} onChange={(e) => setStart(e.target.value)} aria-label="שעת התחלה" className={field} />
            <span className="text-ink-soft">
              עד <bdi dir="ltr">{end}</bdi>
            </span>
          </div>
          <fieldset>
            <legend className="mb-2 text-ink-soft">אורך</legend>
            <div className="flex flex-wrap items-center gap-1.5">
              {LENGTHS.map((m) => (
                <Toggle variant="chip" key={m} pressed={minutes === m} onPressedChange={() => setMinutes(m)} className="text-sm">
                  {duration(m)}
                </Toggle>
              ))}
              <input
                type="number"
                inputMode="numeric"
                min={15}
                max={360}
                step={5}
                value={minutes}
                onChange={(e) => setMinutes(Math.max(0, Math.min(360, Number(e.target.value) || 0)))}
                aria-label="אורך בדקות"
                className={`${field} w-20 text-center tabular-nums`}
              />
            </div>
          </fieldset>
        </div>

        {error && (
          <p className="mt-3 text-sm text-bad" role="alert">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={pending || minutes < 15 || !start}>
            שמירה
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            ביטול
          </Button>
          <span className="flex-1" />
          {cut && (
            <Button
              type="button"
              variant="ghost"
              className="text-bad"
              disabled={pending}
              onClick={() => {
                if (!onDelete) return go(() => setSessionCut(cut, true), "המפגש נמחק");
                onDelete();
                onClose();
              }}
            >
              מחיקה
            </Button>
          )}
          {moved && (
            <Button type="button" variant="outline" disabled={pending} onClick={() => go(() => setSessionMove(sessionKey, null), "המפגש חזר למקומו בתוכנית")}>
              חזרה לתוכנית
            </Button>
          )}
        </div>
      </form>
    </ResponsiveDialog>
  );
}
