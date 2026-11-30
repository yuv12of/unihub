/**
 * My own changes to university meetings (client-safe, pure).
 * A meeting that came from the university's calendar (Sheilta, Opal, a mail update) can be moved,
 * shortened or marked as cancelled by hand, one meeting at a time, when the university changed it
 * and the calendar hasn't caught up. The change lives on the event row; `event_edits` remembers what
 * the calendar said (migration 0046), so it survives a sync and can be undone.
 */

/** Sources whose events are the university's (Google events are changed in Google; my own in the event editor). */
export const UNIVERSITY_SOURCES = ["sheilta", "opal", "mail"] as const;

/** How far from the calendar's date a meeting can be moved. */
export const MEETING_RANGE_DAYS = 60;

/** What the calendar said before I changed the meeting. */
export interface MeetingOriginal {
  date: string;
  start: string | null;
  end: string | null;
  location: string | null;
  cancelled: boolean;
}

export interface MeetingChange {
  date: string;
  start: string;
  end: string;
  location: string | null;
  cancelled: boolean;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const dayNumber = (iso: string) => Date.parse(iso + "T00:00:00Z") / 86_400_000;

/** A real calendar date in YYYY-MM-DD (rejects 2027-02-31). */
export function isDate(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** A timed event of mine that came from the university's calendar. */
export function canEditMeeting(e: { source: string; start_time: string | null; end_time: string | null; invited_by?: string }) {
  return (UNIVERSITY_SOURCES as readonly string[]).includes(e.source) && !e.invited_by && !!e.start_time && !!e.end_time;
}

/** Why a change can't be saved (Hebrew), or null when it is fine. `from` = the calendar's date of the meeting. */
export function meetingChangeError(c: MeetingChange, from: string): string | null {
  if (!isDate(c.date)) return "תאריך לא תקין";
  if (!TIME.test(c.start) || !TIME.test(c.end)) return "שעות לא תקינות";
  if (toMin(c.end) <= toMin(c.start)) return "שעת הסיום צריכה להיות אחרי שעת ההתחלה";
  if (toMin(c.end) - toMin(c.start) < 15) return "מפגש של רבע שעה לפחות";
  if (Math.abs(dayNumber(c.date) - dayNumber(from)) > MEETING_RANGE_DAYS) return "אפשר להזיז עד חודשיים מהמועד המקורי";
  if ((c.location ?? "").length > 200) return "המקום ארוך מדי";
  return null;
}

const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat("he-IL", { timeZone: "UTC", weekday: "short", day: "numeric", month: "numeric" }).format(new Date(iso + "T00:00:00Z"));

/** "יום א׳, 13.12 ⁦18:00–21:00⁩": the calendar's version, for "moved from" lines. Times are kept left-to-right. */
export function originalLabel(o: MeetingOriginal) {
  const time = o.start ? ` ⁦${o.start}${o.end ? `–${o.end}` : ""}⁩` : "";
  return `${dayLabel(o.date)}${time}`;
}

/**
 * What changed compared with the calendar, as a short note: "הוזז ידנית מיום א׳, 13.12 18:00–21:00",
 * "השעות שונו ידנית (במקור 18:00–21:00)", "בוטל ידנית", "המקום שונה ידנית".
 */
export function changeNote(o: MeetingOriginal, now: { date: string; start_time: string | null; end_time: string | null; location: string | null; cancelled: boolean }) {
  if (now.cancelled && !o.cancelled) return "סומן כמבוטל ידנית";
  if (now.date !== o.date) return `הוזז ידנית מ${originalLabel(o)}`;
  if (now.start_time !== o.start || now.end_time !== o.end) return `השעות שונו ידנית (במקור ⁦${o.start ?? ""}${o.end ? `–${o.end}` : ""}⁩)`;
  if (!now.cancelled && o.cancelled) return "הוחזר ידנית אחרי ביטול";
  if ((now.location ?? null) !== (o.location ?? null)) return "המקום שונה ידנית";
  return "שונה ידנית";
}
