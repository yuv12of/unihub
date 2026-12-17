-- 0051 widget feed: a private, read-only key for the Scriptable Home Screen / Lock Screen widgets.
-- The key is sent only as "Authorization: Bearer <key>" to /api/widget, which calls widget_feed with it.
-- widget_feed returns the plan feed + cards due + this semester's reading weeks, and nothing else.
-- Idempotent. One policy per table, in its own block (the live database cancels combined statements).

create table if not exists public.widget_feeds (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  created_at timestamptz not null default now()
);
alter table public.widget_feeds enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'widget_feeds' and policyname = 'own widget key') then
    create policy "own widget key" on public.widget_feeds for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;

create or replace function public.widget_feed(p_token text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare uid uuid;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select f.user_id into uid from public.widget_feeds f where f.token = p_token;
  if uid is null then return null; end if;
  return public._feed_for(uid) || jsonb_build_object(
    'cards_due', (select count(*) from public.cards c where c.user_id = uid and c.due_at <= now()),
    'readings', coalesce((select jsonb_agg(jsonb_build_object('course_code', r.course_code, 'ref', r.ref, 'starts', r.starts, 'label', r.label) order by r.starts, r.course_code, r.ref)
                          from public.course_readings r
                          where r.kind = 'week' and r.semester = public.current_semester()
                            and r.course_code in (select uc.course_code from public.user_courses uc where uc.user_id = uid and uc.semester = public.current_semester())), '[]'::jsonb)
  );
end; $function$;

revoke all on function public.widget_feed(p_token text) from public, anon, authenticated;
grant execute on function public.widget_feed(p_token text) to anon, service_role;
