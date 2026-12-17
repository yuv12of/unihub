import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../supabase/migrations/0051_widget_feed.sql", import.meta.url), "utf8");
const start = sql.indexOf("function public.widget_feed");
const fn = sql.slice(start, sql.indexOf("$function$;", sql.indexOf("$function$", start) + 1) + "$function$;".length);

describe("0051_widget_feed.sql", () => {
  it("creates the table idempotently with exactly one policy in an if-not-exists block", () => {
    expect(sql).toContain("create table if not exists public.widget_feeds");
    expect(sql).toMatch(/references auth\.users \(id\) on delete cascade/);
    expect(sql).toContain("encode(extensions.gen_random_bytes(24), 'hex')");
    expect(sql).toMatch(/create policy/g);
    expect(sql.match(/create policy/g)).toHaveLength(1);
    const blocks = sql.match(/do \$\$ begin\s+if not exists \(select 1 from pg_policies[\s\S]*?end \$\$;/g) ?? [];
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatch(/for all to authenticated/);
    expect(blocks[0]).toMatch(/using \(\(select auth\.uid\(\)\) = user_id\) with check \(\(select auth\.uid\(\)\) = user_id\)/);
  });
  it("widget_feed is a locked-down read-only token RPC", () => {
    expect(fn.length).toBeGreaterThan(200);
    expect(fn).toMatch(/stable\s+security definer/i);
    expect(fn).toMatch(/set search_path to ''/i);
    expect(fn).toContain("widget_feeds");
    expect(fn).toContain("_feed_for(uid)");
    expect(fn).toContain("'cards_due'");
    expect(fn).toContain("'readings'");
    expect(fn).toContain("length(p_token) < 32");
    for (const w of ["mails", "push_subscriptions", "ingest_tokens", "insert", "update", "delete"]) {
      expect(fn, w).not.toMatch(new RegExp(`\\b${w}\\b`, "i"));
    }
    expect(sql).toMatch(/revoke all on function public\.widget_feed\(p_token text\) from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.widget_feed\(p_token text\) to anon, service_role/);
  });
  it("readings are this semester's weeks of the user's courses", () => {
    expect(fn).toContain("kind = 'week'");
    expect(fn).toContain("public.current_semester()");
    expect(fn).toContain("public.user_courses");
  });
});
