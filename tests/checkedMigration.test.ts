import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../supabase/migrations/0049_checked_assignments.sql", import.meta.url), "utf8");
const fn = sql.slice(sql.indexOf("function public.checked_open"));

describe("0049_checked_assignments.sql", () => {
  it("creates both tables idempotently", () => {
    expect(sql).toContain("create table if not exists public.checked_assignments");
    expect(sql).toContain("create table if not exists public.checked_notes");
    expect(sql).toContain("unique (user_id, course_code, semester, n)");
  });
  it("has exactly one policy per table, each in its own if-not-exists block", () => {
    const policies = sql.match(/create policy/g) ?? [];
    expect(policies).toHaveLength(2);
    const blocks = sql.match(/do \$\$ begin\s+if not exists \(select 1 from pg_policies[\s\S]*?end \$\$;/g) ?? [];
    expect(blocks).toHaveLength(2);
    for (const b of blocks) expect(b.match(/create policy/g)).toHaveLength(1);
  });
  it("checked_open is a locked-down token RPC for the owner only", () => {
    expect(fn).toMatch(/security definer/i);
    expect(fn).toMatch(/set search_path to ''/i);
    expect(fn).toContain("ingest_tokens");
    expect(fn).toContain("is_admin");
    expect(fn).toContain("on conflict (user_id, course_code, semester, n)");
    expect(sql).toMatch(/grant execute on function public\.checked_open\([^)]*\) to anon, authenticated/);
  });
});
