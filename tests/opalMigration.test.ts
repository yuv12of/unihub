import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(`${process.cwd()}/supabase/migrations/0050_opal_assignments.sql`, "utf8");

describe("0050_opal_assignments.sql", () => {
  it("one row per assignment of mine, idempotent", () => {
    expect(sql).toContain("create table if not exists public.opal_assignments");
    expect(sql).toContain("unique (user_id, course_code, semester, n)");
  });
  it("only Opal links are stored", () => {
    expect(sql).toMatch(/url text check \(url is null or url ~ '\^https:\/\/opal\\\.openu\\\.ac\\\.il\/mod\/\(ouilassign\|quiz\)\/view\\\.php\\\?id=\\d\+\$'\)/);
  });
  it("RLS with one owner policy in its own block", () => {
    expect(sql).toContain("enable row level security");
    expect(sql.match(/create policy/g)).toHaveLength(1);
    expect(sql).toMatch(/do \$\$ begin\s+if not exists \(select 1 from pg_policies/);
  });
  it("knows every status Opal uses", () => {
    expect(sql).toContain("status in ('checked', 'checking', 'wait', 'submitted', 'notsubmitted', 'other')");
  });
});
