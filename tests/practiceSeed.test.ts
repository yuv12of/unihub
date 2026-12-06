import { describe, expect, it } from "vitest";
import { buildSeedSql } from "@/lib/unitPractice/seed";
import type { UnitSource } from "@/lib/unitPractice/types";

const unit: UnitSource = {
  course: "20474",
  unit: 2,
  title: "סדרות וגבולות",
  chapter_match: "^2\\.\\d",
  items: [
    { kind: "mcq", prompt: "איזו?", options: ["א", "ב"], answer: 1, explanation: "כי" },
    { kind: "truefalse", prompt: "נכון?", answer: false, explanation: "לא" },
    { kind: "recall", prompt: "הגדר", answer: "$\\forall \\varepsilon>0$", explanation: "ההגדרה" },
  ],
  questions: [
    {
      n: 1,
      style: "exam",
      title: "גבול",
      intro: "יהי $a_n$",
      difficulty: 2,
      parts: [
        { label: "א", prompt: "הוכח", solution: "פתרון", checklist: ["אחד"], points: 10, checkpoints: [{ prompt: "?", options: ["1", "2"], answer: 0, explanation: "כי", nudge: "חשוב" }] },
        { label: "ב", prompt: "חשב", solution: "פתרון ב", checklist: ["שניים"], points: 15, checkpoints: [] },
      ],
    },
  ],
};

describe("buildSeedSql", () => {
  const sql = buildSeedSql(unit);
  it("upserts the unit by course and unit number", () => {
    expect(sql).toContain("on conflict (course_code, unit)");
  });
  it("replaces only authored questions and the items", () => {
    expect(sql).toMatch(/delete from public\.practice_questions where unit_id = .* and source = 'authored'/);
    expect(sql).toMatch(/delete from public\.knowledge_items where unit_id = /);
  });
  it("inserts every part label", () => {
    expect(sql).toContain("$q$א$q$");
    expect(sql).toContain("$q$ב$q$");
  });
  it("keeps the answer as jsonb", () => {
    expect(sql).toContain("$q$false$q$::jsonb");
  });
  it("runs as one transaction-safe do block", () => {
    expect(sql.trim().startsWith("do $seed$")).toBe(true);
    expect(sql.trim().endsWith("$seed$;")).toBe(true);
  });
  it("refuses text containing the quote tag", () => {
    expect(() => buildSeedSql({ ...unit, title: "x $q$ y" })).toThrow(/\$q\$/);
  });
});
