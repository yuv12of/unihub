import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateUnit } from "@/lib/unitPractice/validate";
import type { UnitSource } from "@/lib/unitPractice/types";

const root = join(process.cwd(), "content/practice");
const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json"));

describe("authored practice content", () => {
  it("has the Infi 1 units 1–3", () => {
    expect(files.sort()).toEqual(expect.arrayContaining(["20474/unit-1.json", "20474/unit-2.json", "20474/unit-3.json"]));
  });
  for (const f of files) {
    it(`${f} passes every rule`, () => {
      const u = JSON.parse(readFileSync(join(root, f), "utf8")) as UnitSource;
      expect(validateUnit(u)).toEqual([]);
      expect(`${u.course}/unit-${u.unit}.json`).toBe(f);
      const qs = u.questions.map((q) => q.style);
      expect(qs.filter((s) => s === "exam").length).toBeGreaterThanOrEqual(2);
      expect(qs.filter((s) => s === "maman").length).toBeGreaterThanOrEqual(2);
      for (const q of u.questions) for (const p of q.parts) expect(p.checklist.length).toBeGreaterThanOrEqual(3);
    });
  }
});
