import { describe, expect, it } from "vitest";
import { texErrors, validateUnit } from "@/lib/unitPractice/validate";
import type { KnowledgeItem, Question, UnitSource } from "@/lib/unitPractice/types";

function items(mcq: number, recall: number, tf: number): KnowledgeItem[] {
  return [
    ...Array.from({ length: mcq }, (_, i): KnowledgeItem => ({ kind: "mcq", prompt: `שאלה ${i}`, options: ["א", "ב", "ג", "ד"], answer: 1, explanation: "כי" })),
    ...Array.from({ length: recall }, (_, i): KnowledgeItem => ({ kind: "recall", prompt: `הגדר ${i}`, answer: "$a_n \\to L$", explanation: "כי" })),
    ...Array.from({ length: tf }, (_, i): KnowledgeItem => ({ kind: "truefalse", prompt: `נכון? ${i}`, answer: true, explanation: "כי" })),
  ];
}

function question(n: number): Question {
  return {
    n,
    style: n % 2 ? "exam" : "maman",
    title: `שאלה ${n}`,
    intro: "יהי $a_n$ סדרה.",
    difficulty: 2,
    parts: [
      {
        label: "א",
        prompt: "הוכח ש-$\\lim a_n = 0$.",
        solution: "נבחר $N > \\frac{1}{\\varepsilon}$.",
        checklist: ["בחירת N", "הסקה"],
        points: 10,
        checkpoints: [{ prompt: "מה צריך להראות?", options: ["1", "2", "3", "4"], answer: 0, explanation: "כי", nudge: "חשוב על ההגדרה" }],
      },
    ],
  };
}

function unit(over: Partial<UnitSource> = {}): UnitSource {
  return { course: "20474", unit: 1, title: "המספרים הממשיים", chapter_match: "^יחידה 1:", items: items(4, 3, 3), questions: [1, 2, 3, 4].map(question), ...over };
}

describe("validateUnit", () => {
  it("accepts a valid unit", () => {
    expect(validateUnit(unit())).toEqual([]);
  });
  it("rejects more than half mcq", () => {
    expect(validateUnit(unit({ items: items(6, 3, 1) })).join(" ")).toContain("mcq");
  });
  it("rejects fewer than 3 recall items", () => {
    expect(validateUnit(unit({ items: items(4, 2, 4) })).join(" ")).toContain("recall");
  });
  it("rejects a checkpoint answer index out of range", () => {
    const q = question(1);
    q.parts[0].checkpoints[0].answer = 4;
    expect(validateUnit(unit({ questions: [q, question(2), question(3), question(4)] })).join(" ")).toContain("answer index");
  });
  it("rejects an empty checklist", () => {
    const q = question(1);
    q.parts[0].checklist = [];
    expect(validateUnit(unit({ questions: [q, question(2), question(3), question(4)] })).join(" ")).toContain("checklist");
  });
  it("rejects broken TeX", () => {
    const q = question(1);
    q.parts[0].prompt = "חשב $\\frac{1}{$";
    expect(validateUnit(unit({ questions: [q, question(2), question(3), question(4)] })).join(" ")).toContain("tex");
  });
});

describe("texErrors", () => {
  it("flags an odd number of $", () => {
    expect(texErrors("יהי $a_n סדרה").join(" ")).toContain("unbalanced");
  });
  it("accepts display math and escaped dollars", () => {
    expect(texErrors("עולה \\$5 ו- $$\\sum_{k=1}^n k$$")).toEqual([]);
  });
});
