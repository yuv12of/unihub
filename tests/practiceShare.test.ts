import { describe, expect, it } from "vitest";
import { parseQuestionNumbers, questionLabel, signShare, unsignShare, unitLabel } from "@/lib/unitPractice/share";
import { checkedChoices, parsePick, signCheckedShare, unsignCheckedShare } from "@/lib/checkedShare";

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

describe("checked-assignment share tokens", () => {
  const c = { uid: "u", code: "20474", n: "01", path: "u/20474/2027a/x-checked-01.pdf", name: "x.pdf", exp: Date.now() + 60_000 };
  it("round-trips", () => {
    expect(unsignCheckedShare(signCheckedShare(c, "k"), "k")).toEqual(c);
  });
  it("a practice token can't be used as a checked one, nor the other way round", () => {
    const p = { uid: "u", unit: "unit-id", questions: ["q1"], path: "u/20474/2027a/x.pdf", name: "x.pdf", exp: Date.now() + 60_000 };
    expect(unsignCheckedShare(signShare(p, "k"), "k")).toBeNull();
    expect(unsignShare(signCheckedShare(c, "k"), "k")).toBeNull();
  });
  it("rejects an expired token", () => {
    expect(unsignCheckedShare(signCheckedShare({ ...c, exp: Date.now() - 1 }, "k"), "k")).toBeNull();
  });
});

describe("checkedChoices: the Shortcut's list", () => {
  const assignments = [
    { code: "20474", short: "אינפי", n: "01" },
    { code: "20474", short: "אינפי", n: "03" },
    { code: "20109", short: "לינארית", n: "01" },
  ];
  it("lists waiting assignments first, marked, then the rest of the file assignments", () => {
    const list = checkedChoices(assignments, [{ course_code: "20474", n: "03" }]);
    expect(Object.entries(list)).toEqual([
      ["ממ״ן 03 באינפי (מחכה)", "20474-03"],
      ["ממ״ן 01 באינפי", "20474-01"],
      ["ממ״ן 01 בלינארית", "20109-01"],
    ]);
  });
  it("reads a pick back, and refuses junk", () => {
    expect(parsePick("20474-03")).toEqual({ code: "20474", n: "03" });
    expect(parsePick("20474-03; drop")).toBeNull();
  });
});
