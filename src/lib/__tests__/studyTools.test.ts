import { test } from "node:test";
import assert from "node:assert/strict";
import { PART, byPart, comparePart, hintLog, hintPart, partTitle, readLevels, reviewLine, type ReviewComment } from "@/lib/studyTools";

test("part keys: titles and sheet order", () => {
  assert.equal(partTitle("3ב(1)"), "שאלה 3 סעיף ב(1)");
  assert.equal(partTitle("2"), "שאלה 2");
  assert.deepEqual(["10", "2ב", "1", "2א", "2ב(2)", "2ב(1)"].sort(comparePart), ["1", "2א", "2ב", "2ב(1)", "2ב(2)", "10"]);
  assert.ok(PART.test("3ב(1)") && PART.test("12") && !PART.test("ב") && !PART.test("3ב(12)"));
});

test("hint texts are read tolerantly: strings only, at most four", () => {
  assert.deepEqual(readLevels([" כיוון ", 5, "", null, "רמז", "רעיון", "צעד", "עוד"]), ["כיוון", "רמז", "רעיון", "צעד"]);
  assert.deepEqual(readLevels("כיוון"), []);
  assert.deepEqual(readLevels(null), []);
});

test("the browser gets only the hints I opened", () => {
  const row = { part: "2א", topic: " סדרות ", levels: ["א", "ב", "ג"], revealed: 1, revealed_at: "2026-11-29T10:00:00Z" };
  assert.deepEqual(hintPart(row), { part: "2א", topic: "סדרות", levels: 3, open: ["א"], openedAt: "2026-11-29T10:00:00Z" });
  assert.deepEqual(hintPart({ ...row, revealed: 0 }).open, []);
  assert.equal(hintPart({ ...row, revealed: 0 }).openedAt, null);
  // more opened than exist (the hints were rewritten shorter): all of them, no more
  assert.deepEqual(hintPart({ ...row, revealed: 9 }).open, ["א", "ב", "ג"]);
  assert.equal(JSON.stringify(hintPart(row)).includes("ג"), false);
});

test("the review list before the exam: parts that needed the most hints first", () => {
  const rows = [
    { n: "04", part: "1א", topic: null, levels: ["א", "ב", "ג"], revealed: 1, revealed_at: "x" },
    { n: "04", part: "2ב", topic: "גבולות חלקיים", levels: ["א", "ב", "ג"], revealed: 3, revealed_at: "x" },
    { n: "03", part: "1", topic: null, levels: ["א", "ב"], revealed: 0, revealed_at: null },
    { n: "03", part: "3", topic: null, levels: ["א", "ב"], revealed: 1, revealed_at: "x" },
  ];
  assert.deepEqual(
    hintLog(rows).map((l) => `${l.n}:${l.part} ${l.opened}/${l.levels}`),
    ["04:2ב 3/3", "03:3 1/2", "04:1א 1/3"],
  );
});

const c = (over: Partial<ReviewComment>): ReviewComment => ({ id: "x", part: null, page: null, line: null, tag: "gap", comment: "…", resolved: false, lost: null, sure: true, ...over });

test("review comments by part, whole-solution comments last", () => {
  const groups = byPart([c({ id: "1", part: "2ב" }), c({ id: "2" }), c({ id: "3", part: "1א" }), c({ id: "4", part: "2ב" })]);
  assert.deepEqual(
    groups.map((g) => `${g.part ?? "all"}:${g.comments.map((x) => x.id).join("")}`),
    ["1א:3", "2ב:14", "all:2"],
  );
});

test("one line about a review", () => {
  assert.equal(reviewLine([]), "אין הערות");
  assert.equal(reviewLine([c({ tag: "ok" })]), "אין הערות");
  assert.equal(reviewLine([c({}), c({ resolved: true }), c({ tag: "ok" })]), "הערה אחת פתוחה");
  assert.equal(reviewLine([c({}), c({ tag: "citation" })]), "2 הערות פתוחות");
  assert.equal(reviewLine([c({ resolved: true })]), "הכול טופל");
});
