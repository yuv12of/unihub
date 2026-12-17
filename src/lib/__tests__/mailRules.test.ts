import { test } from "node:test";
import assert from "node:assert/strict";
import { runMailRules, type TutorialLike } from "@/lib/mailRules";
import type { Course } from "@/lib/semester";

// OCR text of the university's letters, as stored in mail_attachments (personal details removed).
// The OCR writes hour ranges in visual (right-to-left) order: "20:00-18:00" means 18:00 to 20:00.
const TWO_AND_TWO = `מבני נתונים ומבוא לאלגוריתמים (20407)
סמסטר סתיו תשפ"ז (א2027)
הנחיה מקוונת (780) 03
13/12/2026
שלום רב,  הנדון: ביטול מפגשים ועידכון לגבי מפגשים חלופיים  ברצוננו לעדכנך על ביטול המפגשים ב:
יום ב' תאריך 18.01.2027 מרכז לימוד 780 שעות 20:00-18:00  יום ב' תאריך 25.01.2027 מרכז לימוד 780 שעות 20:00-18:00
מפגשים חלופיים יתקיימו ב:
יום ב' תאריך 14.12.2026 מרכז לימוד 780 שעות 20:00-18:00  יום ב' תאריך 28.12.2026 מרכז לימוד 780 שעות 20:00-18:00
מנהל שירותי הוראה`;

const ONE_AND_ONE = `חשבון אינפיניטסימלי 1 (20474)
סמסטר סתיו תשפ"ז (א2027)
25/11/2026
שלום רב,  הנדון: ביטול מפגש ועידכון לגבי מפגש חלופי  ברצוננו לעדכנך על ביטול המפגש ב:  יום ג' תאריך 01.12.2026 מרכז לימוד 780 שעות 21:00-18:00  מפגש חלופי יתקיים ב:  יום ב' תאריך 30.11.2026 מרכז לימוד 780 שעות 21:00-18:00
מנהל שירותי הוראה`;

const course = (code: string, name: string, short: string): Course => ({
  code, name, short, nameEn: null, opalId: null, coordinator: null, finalAssessment: null,
  assignmentWeight: { min: 0, max: 0 }, assignments: [], color: "", hex: "",
});
const courses = [course("20407", "מבני נתונים ומבוא לאלגוריתמים", 'מנמ"א'), course("20474", "חשבון אינפיניטסימלי 1", "אינפי 1")];
const tut = (date: string, course_code: string): TutorialLike => ({ date, course_code, kind: "tutorial", start_time: "18:00" });

const mail = (subject: string, text: string, date: string) => ({
  subject, sender: "do-not-reply@openu.ac.il", body: "", date, attachments: [{ name: "letter.pdf", text }],
});

const brief = (r: ReturnType<typeof runMailRules>) =>
  r.updates.map((u) => [u.kind, u.payload.date, u.payload.start ?? null, u.payload.end ?? null].join(" "));

test("two cancelled meetings + two replacements: all four, hours in the right order", () => {
  const r = runMailRules(
    mail("הודעה על ביטול מפגשים + מפגשים חלופיים", TWO_AND_TWO, "2026-12-13T09:37:49Z"),
    ["2026-12-14", "2026-12-21", "2027-01-18", "2027-01-25"].map((d) => tut(d, "20407")),
    "2026-12-13",
    courses,
  );
  assert.deepEqual(brief(r), [
    "tutorial_cancel 2027-01-18  ",
    "tutorial_cancel 2027-01-25  ",
    "tutorial_new 2026-12-14 18:00 20:00",
    "tutorial_new 2026-12-28 18:00 20:00",
  ]);
  assert.ok(r.updates.every((u) => u.payload.course_code === "20407"));
  assert.match(r.summary ?? "", /18\/1.*25\/1.*14\/12.*28\/12/);
});

test("the letter's own headings decide, even when a replacement date is already a known meeting", () => {
  // 14.12 was already a regular meeting in the calendar; it is still the replacement, not a cancellation.
  const r = runMailRules(
    mail("הודעה על ביטול מפגשים + מפגשים חלופיים", TWO_AND_TWO, "2026-12-13T09:37:49Z"),
    [tut("2026-12-14", "20407")], // and 18.1 / 25.1 are not in the calendar (yet)
    "2026-12-13",
    courses,
  );
  assert.deepEqual(brief(r), [
    "tutorial_cancel 2027-01-18  ",
    "tutorial_cancel 2027-01-25  ",
    "tutorial_new 2026-12-14 18:00 20:00",
    "tutorial_new 2026-12-28 18:00 20:00",
  ]);
});

test("one cancelled + one replacement (25.11 letter): 1.12 cancelled, 30.11 added 18:00–21:00", () => {
  const r = runMailRules(
    mail("הודעה על ביטול מפגש + מפגש חלופי", ONE_AND_ONE, "2026-11-25T08:11:33Z"),
    [tut("2026-12-01", "20474")],
    "2026-11-25",
    courses,
  );
  assert.deepEqual(brief(r), ["tutorial_cancel 2026-12-01  ", "tutorial_new 2026-11-30 18:00 21:00"]);
});

test("no headings: known meetings are cancelled, every other dated slot is a replacement", () => {
  const text = "המפגש בוטל. תאריך 18.01.2027 שעות 20:00-18:00 ותאריך 25.01.2027 שעות 20:00-18:00. במקומם: 14.12.2026 שעות 18:00-20:00, 28.12.2026 שעות 18:00-20:00";
  const r = runMailRules(
    mail("שינוי מועד מפגש", text, "2026-12-13T09:37:49Z"),
    ["2027-01-18", "2027-01-25"].map((d) => tut(d, "20407")),
    "2026-12-13",
    [courses[0]],
  );
  assert.deepEqual(brief(r).sort(), [
    "tutorial_cancel 2027-01-18  ",
    "tutorial_cancel 2027-01-25  ",
    "tutorial_new 2026-12-14 18:00 20:00",
    "tutorial_new 2026-12-28 18:00 20:00",
  ]);
});
