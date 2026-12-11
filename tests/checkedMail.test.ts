import { describe, expect, it } from "vitest";
import data from "@/data/semester-2027a.json";
import { courseFromRow, type CourseRow } from "@/lib/semester";
import { runMailRules, type MailInput } from "@/lib/mailRules";

type Raw = { code: string; name: string; assignmentWeight: { min: number; max: number }; assignments: CourseRow["assignments"] };
const courses = (data as unknown as { courses: Raw[] }).courses.map((c) =>
  courseFromRow({ code: c.code, name: c.name, short: "אינפי", min_weight: c.assignmentWeight.min, max_weight: c.assignmentWeight.max, assignments: c.assignments } as CourseRow),
);
const today = "2026-12-10";
const OU = "do-not-reply@openu.ac.il";
// The grade letter of 9.12.2026, as text (20474 assignment 01 is a ממ"ן, 02 a ממ"ח).
const letter = (n: string, grade: number) =>
  `שלום רב\nלידיעתך הסתיימה בדיקת מטלה ${n}\nשהגשת בקורס חשבון אינפיניטסימלי 1 (20474)\nבסמסטר סתיו תשפ"ז (2027א)\nציונך במטלה ${grade}\nפרטים בשאילתא ובמערכת המטלות.`;
const grading = (text: string): MailInput => ({
  subject: "הודעה על סיום בדיקת מטלה",
  sender: OU,
  body: "",
  date: "2026-12-09T17:58:50Z",
  attachments: [{ name: "A51-B28-61952244.PDF", text }],
});

describe("the grading mail opens a checked assignment", () => {
  it("a checked ממ״ן: the grade update stays, and the checked file is asked for", () => {
    const r = runMailRules(grading(letter("01", 100)), [], today, courses);
    expect(r.checked).toEqual({ course_code: "20474", n: "01", grade: 100, label: "ממ״ן 01", short: "אינפי" });
    expect(r.updates.some((u) => u.kind === "grade" && u.payload.n === "01" && u.payload.grade === 100)).toBe(true);
  });
  it("reads the letter when its text comes out in visual (reversed) line order", () => {
    const reversed = `01   לידיעתך הסתיימה בדיקת מטלה\n(20474)   שהגשת בקורס חשבון אינפיניטסימלי 1\n100    ציונך במטלה\nפרטים בשאילתא ובמערכת המטלות.`;
    const r = runMailRules(grading(reversed), [], today, courses);
    expect(r.checked).toEqual({ course_code: "20474", n: "01", grade: 100, label: "ממ״ן 01", short: "אינפי" });
  });
  it("doesn't take a number from the next line as the assignment number", () => {
    const r = runMailRules(grading(`01   לידיעתך הסתיימה בדיקת מטלה\n12 (20474) שהגשת בקורס\n90    ציונך במטלה`), [], today, courses);
    expect(r.checked?.n).toBe("01");
    expect(r.checked?.grade).toBe(90);
  });
  it("still reads the older wording 'ציון: 85'", () => {
    const r = runMailRules(grading(`בדיקת מטלה 03 בקורס 20474 הסתיימה. ציון: 85`), [], today, courses);
    expect(r.checked?.grade).toBe(85);
  });
  it("a checked ממ״ח has no file to fetch", () => {
    const r = runMailRules(grading(letter("02", 90)), [], today, courses);
    expect(r.checked).toBeUndefined();
  });
  it("a submission confirmation is not a checked assignment", () => {
    const r = runMailRules(
      { subject: "אישור הגשת מטלה", sender: OU, body: "מטלה 11 בקורס 20474 התקבלה במערכת", date: "2026-12-09T10:00:00Z", attachments: [] },
      [],
      today,
      courses,
    );
    expect(r.checked).toBeUndefined();
  });
});
