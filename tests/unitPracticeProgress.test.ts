import { describe, expect, it } from "vitest";
import {
  knowledgeStatus,
  latestGrades,
  nextUnitId,
  orderItems,
  reviewLabel,
  solutionVisible,
  stuckTopic,
  unitState,
} from "@/lib/unitPractice/progress";

describe("knowledgeStatus", () => {
  it("passes at 80% on the latest complete run", () => {
    expect(knowledgeStatus([{ total: 10, correct: 8, completed_at: "2026-12-06T10:00:00Z" }], 80)).toEqual({ passed: true, lastPct: 80 });
  });
  it("fails at 70%", () => {
    expect(knowledgeStatus([{ total: 10, correct: 7, completed_at: "2026-12-06T10:00:00Z" }], 80)).toEqual({ passed: false, lastPct: 70 });
  });
  it("ignores an abandoned run after a complete one", () => {
    const runs = [
      { total: 10, correct: 9, completed_at: "2026-12-05T10:00:00Z" },
      { total: null, correct: null, completed_at: null },
    ];
    expect(knowledgeStatus(runs, 80)).toEqual({ passed: true, lastPct: 90 });
  });
  it("counts the latest complete run, not the best", () => {
    const runs = [
      { total: 10, correct: 10, completed_at: "2026-12-04T10:00:00Z" },
      { total: 10, correct: 6, completed_at: "2026-12-05T10:00:00Z" },
    ];
    expect(knowledgeStatus(runs, 80)).toEqual({ passed: false, lastPct: 60 });
  });
  it("has no score before any complete run", () => {
    expect(knowledgeStatus([], 80)).toEqual({ passed: false, lastPct: null });
  });
});

describe("orderItems", () => {
  it("puts last run's misses first, keeping order otherwise", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
    expect(orderItems(items, new Set(["c", "a"])).map((i) => i.id)).toEqual(["a", "c", "b", "d"]);
  });
});

describe("latestGrades", () => {
  it("keeps the newest grade of each part", () => {
    const m = latestGrades([
      { part_id: "p", grade: "none", created_at: "2026-12-05T10:00:00Z" },
      { part_id: "p", grade: "full", created_at: "2026-12-06T10:00:00Z" },
      { part_id: "q", grade: "partial", created_at: "2026-12-06T10:00:00Z" },
    ]);
    expect(m.get("p")).toBe("full");
    expect(m.get("q")).toBe("partial");
  });
});

describe("unitState", () => {
  const base = { passed: true, authoredPartIds: ["p1", "p2"], openComments: 0 };
  it("is new with nothing done", () => {
    expect(unitState({ ...base, passed: false, grades: new Map() })).toBe("new");
  });
  it("is knowledge when grades exist but the check isn't passed", () => {
    expect(unitState({ ...base, passed: false, grades: new Map([["p1", "full"]]) })).toBe("knowledge");
  });
  it("is mastered after a re-grade from none to full", () => {
    const g = latestGrades([
      { part_id: "p1", grade: "none", created_at: "2026-12-05T10:00:00Z" },
      { part_id: "p1", grade: "full", created_at: "2026-12-06T10:00:00Z" },
      { part_id: "p2", grade: "full", created_at: "2026-12-06T10:00:00Z" },
    ]);
    expect(unitState({ ...base, grades: g })).toBe("mastered");
  });
  it("ignores follow-up parts for mastery", () => {
    expect(unitState({ ...base, grades: new Map([["p1", "full"], ["p2", "full"], ["f1", "none"]]) })).toBe("mastered");
  });
  it("stays at questions with an open review comment", () => {
    expect(unitState({ ...base, grades: new Map([["p1", "full"], ["p2", "full"]]), openComments: 1 })).toBe("questions");
  });
  it("stays at questions with a partial grade", () => {
    expect(unitState({ ...base, grades: new Map([["p1", "full"], ["p2", "partial"]]) })).toBe("questions");
  });
});

describe("nextUnitId", () => {
  it("is the first unit by position that isn't mastered", () => {
    expect(
      nextUnitId([
        { id: "u2", position: 2, state: "questions" },
        { id: "u1", position: 1, state: "mastered" },
        { id: "u3", position: 3, state: "new" },
      ]),
    ).toBe("u2");
  });
  it("is null when all are mastered", () => {
    expect(nextUnitId([{ id: "u1", position: 1, state: "mastered" }])).toBeNull();
  });
});

describe("solutionVisible", () => {
  it("needs every checkpoint picked", () => {
    expect(solutionVisible(["a", "b"], new Set(["a"]), true)).toBe(false);
  });
  it("needs the attempt", () => {
    expect(solutionVisible(["a", "b"], new Set(["a", "b"]), false)).toBe(false);
  });
  it("opens with both", () => {
    expect(solutionVisible(["a", "b"], new Set(["a", "b"]), true)).toBe(true);
  });
});

describe("stuckTopic and reviewLabel", () => {
  it("names the part", () => {
    expect(stuckTopic("סדרות וגבולות", 3, "ב")).toBe("סדרות וגבולות · שאלה 3ב");
  });
  it("waits for the note before it is found", () => {
    expect(reviewLabel({ status: "pending", note_id: null })).toBe("מחכה לפתק");
    expect(reviewLabel({ status: "pending", note_id: "n" })).toBe("בבדיקה הלילה");
    expect(reviewLabel({ status: "done", note_id: "n" })).toBe("נבדק");
    expect(reviewLabel({ status: "failed", note_id: null })).toBe("נכשל");
  });
});

import { reviewNoteName } from "@/lib/unitPractice/progress";
describe("reviewNoteName", () => {
  it("is the exact note name the overnight step searches", () => {
    expect(reviewNoteName("20474", 1, 3)).toBe("תרגול 20474 יחידה 1 שאלה 3");
  });
});

import { openCommentCount, stuckChange } from "@/lib/unitPractice/progress";
describe("openCommentCount", () => {
  it("ignores ok comments and resolved ones", () => {
    expect(
      openCommentCount([
        { tag: "ok", resolved: false },
        { tag: "gap", resolved: false },
        { tag: "slip", resolved: true },
      ]),
    ).toBe(1);
  });
});
describe("stuckChange", () => {
  it("adds a stuck point for partial/none only when none is open", () => {
    expect(stuckChange("partial", false)).toBe("add");
    expect(stuckChange("none", true)).toBe("none");
  });
  it("resolves the open stuck point when the part is graded full", () => {
    expect(stuckChange("full", true)).toBe("resolve");
    expect(stuckChange("full", false)).toBe("none");
  });
});

import { solutionFileName } from "@/lib/unitPractice/progress";
describe("reviewLabel with an uploaded PDF", () => {
  it("doesn't wait for a note when a PDF is attached", () => {
    expect(reviewLabel({ status: "pending", note_id: null, solution_path: "u/20474/2027a/abc-x.pdf" })).toBe("בבדיקה הלילה");
  });
});
describe("solutionFileName", () => {
  it("shows the uploaded file's own name", () => {
    expect(solutionFileName("u/20474/2027a/mabc12-תרגול שאלה 3.pdf")).toBe("תרגול שאלה 3.pdf");
  });
  it("is null without a file", () => {
    expect(solutionFileName(null)).toBeNull();
  });
});

import { unusedPaths } from "@/lib/unitPractice/progress";
describe("unusedPaths", () => {
  it("keeps a replaced file that other questions' reviews still use", () => {
    expect(unusedPaths(["a.pdf", "b.pdf"], ["b.pdf", "c.pdf"], "new.pdf")).toEqual(["a.pdf"]);
  });
  it("never removes the file just uploaded, and drops empties and duplicates", () => {
    expect(unusedPaths(["new.pdf", "", "a.pdf", "a.pdf"], [], "new.pdf")).toEqual(["a.pdf"]);
  });
});

import { isNewerRequest, isUniqueViolation } from "@/lib/unitPractice/progress";
describe("latest upload wins", () => {
  it("replaces a waiting review only with a request made at the same time or later", () => {
    expect(isNewerRequest("2026-12-07T11:20:00.000Z", "2026-12-07T11:23:00.000Z")).toBe(true);
    expect(isNewerRequest("2026-12-07T11:23:00.000Z", "2026-12-07T11:20:00.000Z")).toBe(false);
    expect(isNewerRequest(null, "2026-12-07T11:20:00.000Z")).toBe(true);
  });
  it("recognises the one-waiting-review rule firing", () => {
    expect(isUniqueViolation({ code: "23505", message: "duplicate key" })).toBe(true);
    expect(isUniqueViolation({ code: "42P01", message: "missing" })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
