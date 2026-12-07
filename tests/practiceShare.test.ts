import { describe, expect, it } from "vitest";
import { parseQuestionNumbers, questionLabel, signShare, unsignShare, unitLabel } from "@/lib/unitPractice/share";

describe("labels for the Shortcut's lists", () => {
  it("names a question with its number first", () => {
    expect(questionLabel(3, "ערך מוחלט")).toBe("שאלה 3 · ערך מוחלט");
  });
  it("names a unit with its number first", () => {
    expect(unitLabel(1, "המספרים הממשיים")).toBe("יחידה 1 · המספרים הממשיים");
  });
});

describe("parseQuestionNumbers", () => {
  it("reads the numbers back from the picked labels", () => {
    expect(parseQuestionNumbers(["שאלה 1 · אינדוקציה", "שאלה 4 · צפיפות"])).toEqual([1, 4]);
  });
  it("accepts plain numbers, a newline-joined string, and drops junk and duplicates", () => {
    expect(parseQuestionNumbers("שאלה 2 · x\nשאלה 2 · x\n3\nבלה")).toEqual([2, 3]);
    expect(parseQuestionNumbers([101, "7"])).toEqual([101, 7]);
  });
});

describe("signShare", () => {
  const p = { uid: "u", unit: "unit-id", questions: ["q1", "q2"], path: "u/20474/2027a/x.pdf", name: "x.pdf", exp: Date.now() + 60_000 };
  it("round-trips", () => {
    expect(unsignShare(signShare(p, "k"), "k")).toEqual(p);
  });
  it("rejects a tampered or expired token, or another key", () => {
    const t = signShare(p, "k");
    expect(unsignShare(t.slice(0, -2) + "xx", "k")).toBeNull();
    expect(unsignShare(t, "other")).toBeNull();
    expect(unsignShare(signShare({ ...p, exp: Date.now() - 1 }, "k"), "k")).toBeNull();
  });
});

import { courseCode, unitRef } from "@/lib/unitPractice/share";
describe("courseCode", () => {
  it("takes the code or the picked label", () => {
    expect(courseCode("20474")).toBe("20474");
    expect(courseCode("אינפי 1 (20474)")).toBe("20474");
  });
  it("is null for an empty or unrelated value", () => {
    expect(courseCode("")).toBeNull();
    expect(courseCode("אינפי")).toBeNull();
    expect(courseCode(null)).toBeNull();
  });
});
describe("unitRef", () => {
  it("takes a unit id", () => {
    expect(unitRef("0a2b3c4d-1111-2222-3333-444455556666")).toEqual({ id: "0a2b3c4d-1111-2222-3333-444455556666" });
  });
  it("takes the picked label or a unit number", () => {
    expect(unitRef("יחידה 2 · סדרות וגבולות")).toEqual({ unit: 2 });
    expect(unitRef("3")).toEqual({ unit: 3 });
  });
  it("is null when empty", () => {
    expect(unitRef("")).toBeNull();
    expect(unitRef("   ")).toBeNull();
  });
});
