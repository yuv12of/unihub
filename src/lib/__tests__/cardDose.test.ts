import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyDose, doseMinutes } from "@/lib/cardDose";

const exams = [
  { course_code: "20407", date: "2027-02-11" },
  { course_code: "20109", date: "2027-02-15" },
  { course_code: "20474", date: "2027-02-22" },
];

test("dose: 15 cards, nearest exam first, at most 6 per course", () => {
  assert.deepEqual(dailyDose({ "20474": 126, "20109": 120, "20407": 36 }, exams), { "20407": 6, "20109": 6, "20474": 3 });
});

test("dose: fills from other courses when one runs out", () => {
  assert.deepEqual(dailyDose({ "20407": 2, "20109": 120 }, exams), { "20407": 2, "20109": 13 });
});

test("dose: cards reviewed today count toward the dose", () => {
  assert.deepEqual(dailyDose({ "20407": 30, "20109": 120, "20474": 126 }, exams, { "20407": 6 }), { "20407": 6, "20109": 6, "20474": 3 });
});

test("dose: nothing due, nothing to do", () => {
  assert.deepEqual(dailyDose({}, exams), {});
});

test("dose minutes", () => {
  assert.equal(doseMinutes(15), 12);
  assert.equal(doseMinutes(2), 3);
  assert.equal(doseMinutes(0), 0);
});
