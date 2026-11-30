import { test } from "node:test";
import assert from "node:assert/strict";
import { canEditMeeting, changeNote, isDate, meetingChangeError, originalLabel, type MeetingChange, type MeetingOriginal } from "@/lib/eventEdit";

const change = (over: Partial<MeetingChange> = {}): MeetingChange => ({ date: "2026-12-15", start: "18:00", end: "21:00", location: null, cancelled: false, ...over });
const orig: MeetingOriginal = { date: "2026-12-13", start: "18:00", end: "21:00", location: null, cancelled: false };
const now = (over: Partial<{ date: string; start_time: string | null; end_time: string | null; location: string | null; cancelled: boolean }> = {}) => ({
  date: "2026-12-13",
  start_time: "18:00",
  end_time: "21:00",
  location: null,
  cancelled: false,
  ...over,
});
/** without the direction marks that keep times left-to-right */
const plain = (s: string) => s.replace(/[⁦⁩]/g, "");

test("only timed events of mine from the university's calendar can be changed this way", () => {
  const e = { source: "sheilta", start_time: "18:00", end_time: "21:00" };
  assert.equal(canEditMeeting(e), true);
  assert.equal(canEditMeeting({ ...e, source: "opal" }), true);
  assert.equal(canEditMeeting({ ...e, source: "mail" }), true);
  assert.equal(canEditMeeting({ ...e, source: "manual" }), false);
  assert.equal(canEditMeeting({ ...e, source: "google" }), false);
  assert.equal(canEditMeeting({ ...e, invited_by: "someone" }), false);
  assert.equal(canEditMeeting({ ...e, start_time: null, end_time: null }), false);
  // a mail update with broken hours (start after end) can still be opened and fixed
  assert.equal(canEditMeeting({ source: "mail", start_time: "21:00", end_time: "18:00" }), true);
});

test("a change needs a real date, hours in order, and a day within two months of the original", () => {
  assert.equal(meetingChangeError(change(), "2026-12-13"), null);
  assert.equal(meetingChangeError(change({ date: "2026-02-31" }), "2026-12-13"), "תאריך לא תקין");
  assert.equal(meetingChangeError(change({ start: "21:00", end: "18:00" }), "2026-12-13"), "שעת הסיום צריכה להיות אחרי שעת ההתחלה");
  assert.equal(meetingChangeError(change({ start: "18:00", end: "18:10" }), "2026-12-13"), "מפגש של רבע שעה לפחות");
  assert.equal(meetingChangeError(change({ start: "9:00" }), "2026-12-13"), "שעות לא תקינות");
  assert.equal(meetingChangeError(change({ end: "24:00" }), "2026-12-13"), "שעות לא תקינות");
  assert.equal(meetingChangeError(change({ date: "2027-02-11" }), "2026-12-13"), null); // 60 days
  assert.equal(meetingChangeError(change({ date: "2027-02-12" }), "2026-12-13"), "אפשר להזיז עד חודשיים מהמועד המקורי");
  assert.equal(meetingChangeError(change({ date: "2026-10-13" }), "2026-12-13"), "אפשר להזיז עד חודשיים מהמועד המקורי");
  assert.equal(meetingChangeError(change({ location: "x".repeat(201) }), "2026-12-13"), "המקום ארוך מדי");
});

test("isDate rejects dates that don't exist", () => {
  assert.equal(isDate("2027-02-28"), true);
  assert.equal(isDate("2027-02-29"), false);
  assert.equal(isDate("27-02-28"), false);
});

test("the note says what was changed, most important first", () => {
  assert.equal(plain(originalLabel(orig)), "יום א׳, 13.12 18:00–21:00");
  assert.equal(plain(changeNote(orig, now({ date: "2026-12-15" }))), "הוזז ידנית מיום א׳, 13.12 18:00–21:00");
  assert.equal(plain(changeNote(orig, now({ start_time: "19:00" }))), "השעות שונו ידנית (במקור 18:00–21:00)");
  assert.equal(changeNote(orig, now({ cancelled: true, date: "2026-12-15" })), "סומן כמבוטל ידנית");
  assert.equal(changeNote(orig, now({ location: "כיתה 4" })), "המקום שונה ידנית");
  assert.equal(changeNote({ ...orig, cancelled: true }, now()), "הוחזר ידנית אחרי ביטול");
});
