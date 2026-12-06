// Prints the SQL that loads one authored practice unit (content/practice/<course>/unit-<n>.json).
// Usage: node --import jiti/register scripts/practice-seed.mjs content/practice/20474/unit-1.json > /tmp/u1.sql
// Exits 1 with the validator's errors when the file breaks a rule (docs/superpowers/specs/2026-12-06-unit-practice-design.md).
import { readFileSync } from "node:fs";
import { validateUnit } from "../src/lib/unitPractice/validate.ts";
import { buildSeedSql } from "../src/lib/unitPractice/seed.ts";

const file = process.argv[2];
if (!file) {
  console.error("usage: node --import jiti/register scripts/practice-seed.mjs <unit.json>");
  process.exit(2);
}
const unit = JSON.parse(readFileSync(file, "utf8"));
const errs = validateUnit(unit);
if (errs.length) {
  console.error(`${file}: ${errs.length} problem(s)`);
  for (const e of errs) console.error(`  - ${e}`);
  process.exit(1);
}
process.stdout.write(buildSeedSql(unit) + "\n");
