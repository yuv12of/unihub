"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { editMeeting, restoreMeeting } from "@/app/act";
import { Icon } from "@/components/Icon";
import { MEETING_RANGE_DAYS, meetingChangeError, originalLabel, type MeetingOriginal } from "@/lib/eventEdit";

const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const weekday = (iso: string) => new Intl.DateTimeFormat("he-IL", { timeZone: "UTC", weekday: "long" }).format(new Date(iso + "T00:00:00Z"));

/** What the editor needs to know about one university meeting. */
export interface MeetingEditorTarget {
  eventId: string;
  title: string;
  date: string;
  start: string;
  end: string;
  location: string | null;
  cancelled: boolean;
  /** what the university's calendar said, when I already changed this meeting */
  original: MeetingOriginal | null;
}

/**
 * Change one meeting that came from the university's calendar: another day, other hours, another
 * place, or cancelled. Only this meeting changes; "back to the calendar" undoes it.
 */
export function MeetingEditor({ target, onClose, onDone }: { target: MeetingEditorTarget; onClose: () => void; onDone: (text: string) => void }) {
  const [date, setDate] = useState(target.date);
  const [start, setStart] = useState(target.start);
  const [end, setEnd] = useState(target.end);
  const [location, setLocation] = useState(target.location ?? "");
  const [cancelled, setCancelled] = useState(target.cancelled);
  const [pending, run] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  const from = target.original?.date ?? target.date;
  // Moving the start keeps the length, as long as the hours were in order to begin with.
  const changeStart = (v: string) => {
    if (v && start && end && toMin(end) > toMin(start)) setEnd(hhmm(Math.min(toMin(v) + toMin(end) - toMin(start), 23 * 60 + 55)));
    setStart(v);
  };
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
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/30 sm:items-center sm:p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="meeting-editor-title"
        className={`panel max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-b-none p-5 text-start sm:rounded-b-[inherit] ${pending ? "opacity-70" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          const change = { date, start, end, location: location.trim() || null, cancelled };
          const bad = meetingChangeError(change, from);
          if (bad) return setError(bad);
          go(
            () => editMeeting(target.eventId, change),
            cancelled && !target.cancelled ? "המפגש סומן כמבוטל" : date !== target.date ? `המפגש הוזז ל${weekday(date)} ⁦${start}⁩` : "המפגש עודכן",
          );
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="meeting-editor-title" className="section-title">
            {target.title}
          </h2>
          <button type="button" onClick={onClose} aria-label="סגירה" className="rounded-lg p-1.5 text-ink-soft hover:bg-bg hover:text-ink">
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <p className="mt-1 text-sm text-ink-soft">
          האוניברסיטה שינתה את המפגש? השינוי כאן חל רק על המפגש הזה, והתוכנית, התזכורות ולוח השנה מתעדכנים לפיו.
        </p>
        {target.original && (
          <p className="mt-2 text-sm">
            לפי לוח האוניברסיטה: <b>{originalLabel(target.original)}</b>
            {target.original.cancelled ? " (בוטל)" : ""}
          </p>
        )}

        <div className="mt-4 space-y-4 text-sm">
          <label className="flex items-center gap-3">
            <Icon name="calendar" className="size-4 text-ink-soft" />
            <input
              type="date"
              required
              dir="ltr"
              value={date}
              min={addDays(from, -MEETING_RANGE_DAYS)}
              max={addDays(from, MEETING_RANGE_DAYS)}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              aria-label="תאריך"
              className={field}
            />
            {date && <span className="text-ink-soft">{weekday(date)}</span>}
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Icon name="timer" className="size-4 text-ink-soft" />
            <input type="time" required step={300} dir="ltr" value={start} onChange={(e) => changeStart(e.target.value)} aria-label="שעת התחלה" className={field} />
            <span className="text-ink-soft">עד</span>
            <input type="time" required step={300} dir="ltr" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="שעת סיום" className={field} />
          </div>
          <label className="flex items-center gap-3">
            <Icon name="pin" className="size-4 text-ink-soft" />
            <input
              type="text"
              maxLength={200}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="מקום (כיתה, זום)"
              aria-label="מקום"
              className={`${field} min-w-0 flex-1`}
            />
          </label>
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} className="size-4" />
            <span>
              המפגש בוטל
              <span className="block text-xs text-ink-soft">הזמן שלו מתפנה ללימוד, ואין תזכורת.</span>
            </span>
          </label>
        </div>

        {error && (
          <p className="mt-3 text-sm text-bad" role="alert">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button type="submit" disabled={pending || !date || !start || !end} className="btn-primary rounded-lg px-4">
            שמירה
          </button>
          <button type="button" onClick={onClose} className="btn-ghost rounded-lg px-3">
            ביטול
          </button>
          <span className="flex-1" />
          {target.original && (
            <button type="button" disabled={pending} onClick={() => go(() => restoreMeeting(target.eventId), "המפגש חזר למועד שבלוח האוניברסיטה")} className="btn rounded-lg px-3">
              <Icon name="undo" className="size-4" />
              חזרה ללוח האוניברסיטה
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/** A small pencil that opens the editor: for lists of meetings (course page, Today). */
export function MeetingEditButton({ target, label = false }: { target: MeetingEditorTarget; label?: boolean }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          label
            ? "inline-flex items-center gap-1 rounded-full border border-rule px-2.5 py-1 text-xs hover:border-ink"
            : "grid size-9 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-bg hover:text-ink [@media(pointer:coarse)]:size-11"
        }
        aria-label={`שינוי מועד: ${target.title}`}
        title="האוניברסיטה שינתה את המפגש? אפשר לעדכן כאן"
      >
        <Icon name="pencil" className={label ? "size-3" : "size-4"} />
        {label && "שינוי מועד"}
      </button>
      {open && <MeetingEditor target={target} onClose={() => setOpen(false)} onDone={setMsg} />}
      {msg && (
        <span className="sr-only" role="status">
          {msg}
        </span>
      )}
    </>
  );
}
