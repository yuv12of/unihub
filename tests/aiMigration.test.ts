import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../supabase/migrations/0051_ai_requests.sql", import.meta.url), "utf8");
const fn = (name: string) => {
  const at = sql.indexOf(`create or replace function public.${name}(`);
  expect(at).toBeGreaterThan(-1);
  return sql.slice(at, sql.indexOf("$function$;", at));
};

describe("0051_ai_requests.sql", () => {
  it("creates the three tables idempotently, with one policy each in its own block", () => {
    for (const t of ["ai_requests", "ai_calls", "ai_state"]) {
      expect(sql).toContain(`create table if not exists public.${t} (`);
      expect(sql).toContain(`alter table public.${t} enable row level security`);
    }
    expect(sql.match(/create policy/g)).toHaveLength(3);
    const blocks = sql.match(/do \$\$ begin\s+if not exists \(select 1 from pg_policies[\s\S]*?end \$\$;/g) ?? [];
    expect(blocks).toHaveLength(3);
    for (const b of blocks) expect(b.match(/create policy/g)).toHaveLength(1);
  });
  it("requests and calls are read-only for the browser; the settings row is the user's own", () => {
    expect(sql).toMatch(/on public\.ai_requests for select to authenticated/);
    expect(sql).toMatch(/on public\.ai_calls for select to authenticated/);
    expect(sql).toMatch(/on public\.ai_state for all to authenticated/);
  });
  it("one open request per subject, instant off and $2 / $40 to start", () => {
    expect(sql).toMatch(/unique index[^;]+\(user_id, kind, dedupe\)\s+where status in \('waiting', 'running'\)/);
    expect(sql).toMatch(/instant_on boolean not null default false/);
    expect(sql).toMatch(/daily_limit_usd numeric\(\d+, ?\d+\) not null default 2/);
    expect(sql).toMatch(/monthly_limit_usd numeric\(\d+, ?\d+\) not null default 40/);
  });
  it("a claim expires after 10 minutes and only its holder can finish", () => {
    expect(fn("ai_claim")).toContain("interval '10 minutes'");
    expect(fn("ai_finish")).toContain("claimed_by = p_worker");
  });
  it("sums cost in SQL by Israeli day", () => {
    for (const f of ["ai_usage", "ai_spent"]) {
      expect(fn(f)).toContain("at time zone 'Asia/Jerusalem'");
      expect(fn(f)).toContain("sum(");
    }
    expect(fn("ai_usage")).toContain("security invoker");
  });
  it("only the server can claim, finish and read another user's spend", () => {
    for (const f of ["ai_claim", "ai_finish", "ai_spent"]) {
      expect(fn(f)).toMatch(/set search_path to ''/);
      expect(sql).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon, authenticated`));
      expect(sql).toMatch(new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to service_role`));
    }
  });
});

describe("moving old hint requests onto the list", () => {
  it("takes only the owner's: anyone signed in can write hint_requests", () => {
    expect(sql.slice(sql.indexOf("insert into public.ai_requests"))).toMatch(/join public\.profiles p on p\.id = r\.user_id and p\.is_admin/);
  });
});

describe("the scheduled fallback matches the request list", () => {
  const doc = readFileSync(new URL("../docs/scheduled-tasks.md", import.meta.url), "utf8");
  const section = doc.slice(doc.indexOf("## AI request list"));
  it("claims and finishes through the same functions, whatever the semester", () => {
    expect(doc).toContain("## AI request list");
    expect(section).toContain("ai_claim(");
    expect(section).toContain("'scheduled'");
    expect(section).toContain("ai_finish(");
    expect(section).toContain("current_semester()");
    expect(section).toContain("CRON_TZ=Asia/Jerusalem 10 13 * * *");
    const prompts = section.match(/```\n[\s\S]*?```/g)?.join("\n") ?? "";
    expect(prompts).toContain("ai_claim(");
    expect(prompts).not.toContain("2027א");
  });
});
