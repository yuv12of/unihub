-- 0051: AI requests, what each Claude call cost, and the owner's limits (study desk, part 1).
-- Every request is a row before anything runs. The site tries it at once through the Claude API;
-- whatever stays 'waiting' is answered by the owner's scheduled Claude tasks (docs/scheduled-tasks.md).
-- Both sides take a row with ai_claim and close it with ai_finish, so nothing is answered twice.
-- Idempotent.

create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('hints')),
  -- what it is about, as one key: hints = "<course>|<semester>|<n>"
  dedupe text not null check (length(dedupe) between 1 and 200),
  subject jsonb not null default '{}'::jsonb check (jsonb_typeof(subject) = 'object'),
  status text not null default 'waiting' check (status in ('waiting', 'running', 'done', 'failed')),
  -- who answered: the site through the API, or a scheduled task
  route text check (route in ('instant', 'scheduled')),
  -- instant tries only: after 3 the request is left to the scheduled task
  attempts integer not null default 0,
  claimed_by text,
  claimed_at timestamptz,
  error text check (error is null or length(error) <= 300),
  requested_at timestamptz not null default now(),
  done_at timestamptz
);
create unique index if not exists ai_requests_one_open on public.ai_requests (user_id, kind, dedupe)
  where status in ('waiting', 'running');
create index if not exists ai_requests_by_time on public.ai_requests (user_id, requested_at desc);
alter table public.ai_requests enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'ai_requests' and policyname = 'read own ai requests') then
    create policy "read own ai requests" on public.ai_requests for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end $$;

-- One row per API call: tokens used and their list price at the time.
create table if not exists public.ai_calls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid references public.ai_requests (id) on delete set null,
  kind text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cache_write_tokens integer not null default 0,
  cache_read_tokens integer not null default 0,
  cost_usd numeric(10, 5) not null default 0,
  ok boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists ai_calls_by_time on public.ai_calls (user_id, created_at);
create index if not exists ai_calls_by_request on public.ai_calls (request_id);
alter table public.ai_calls enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'ai_calls' and policyname = 'read own ai calls') then
    create policy "read own ai calls" on public.ai_calls for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end $$;

-- My settings, and why instant answers are paused (credits ran out, or the key stopped working).
create table if not exists public.ai_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  instant_on boolean not null default false,
  daily_limit_usd numeric(6, 2) not null default 2 check (daily_limit_usd between 0 and 20),
  monthly_limit_usd numeric(6, 2) not null default 40 check (monthly_limit_usd between 0 and 200),
  -- the day on which I chose to go over the daily limit
  lift_date date,
  paused_reason text check (paused_reason in ('credits', 'key')),
  retry_at timestamptz
);
alter table public.ai_state enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'ai_state' and policyname = 'own ai state') then
    create policy "own ai state" on public.ai_state for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;

-- Take a request: a waiting one, or one whose worker went silent for 10 minutes. True when it's mine.
create or replace function public.ai_claim(p_id uuid, p_worker text, p_route text)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  update public.ai_requests
     set status = 'running', claimed_by = p_worker, claimed_at = now(), route = p_route,
         attempts = attempts + case when p_route = 'instant' then 1 else 0 end
   where id = p_id
     and (status = 'waiting' or (status = 'running' and claimed_at < now() - interval '10 minutes'));
  return found;
end $function$;

-- Close a request I hold: done, failed (with the reason), or back to waiting. False when it isn't mine any more.
create or replace function public.ai_finish(p_id uuid, p_worker text, p_status text, p_error text default null)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if p_status not in ('done', 'failed', 'waiting') then raise exception 'bad status'; end if;
  update public.ai_requests
     set status = p_status, error = left(p_error, 300), claimed_by = null, claimed_at = null,
         route = case when p_status = 'waiting' then null else route end,
         done_at = case when p_status = 'waiting' then null else now() end
   where id = p_id and claimed_by = p_worker and status = 'running';
  return found;
end $function$;

-- What I spent, by Israeli day and task. Runs as the caller, so RLS keeps it to my own rows.
create or replace function public.ai_usage(p_from date, p_to date)
 returns table (day date, kind text, route text, requests bigint, cost_usd numeric)
 language sql
 stable
 security invoker
 set search_path to ''
as $function$
  select (c.created_at at time zone 'Asia/Jerusalem')::date, c.kind, 'instant'::text,
         count(distinct c.request_id), sum(c.cost_usd)
    from public.ai_calls c
   where c.user_id = (select auth.uid())
     and (c.created_at at time zone 'Asia/Jerusalem')::date between p_from and p_to
   group by 1, 2
  union all
  select (r.done_at at time zone 'Asia/Jerusalem')::date, r.kind, 'scheduled'::text, count(*), 0
    from public.ai_requests r
   where r.user_id = (select auth.uid()) and r.route = 'scheduled' and r.status = 'done'
     and (r.done_at at time zone 'Asia/Jerusalem')::date between p_from and p_to
   group by 1, 2
$function$;

-- Spent today and this month (Israel time), for the limits. Server only.
create or replace function public.ai_spent(p_user uuid)
 returns table (today numeric, month numeric)
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select coalesce(sum(cost_usd) filter (where (created_at at time zone 'Asia/Jerusalem')::date = (now() at time zone 'Asia/Jerusalem')::date), 0),
         coalesce(sum(cost_usd), 0)
    from public.ai_calls
   where user_id = p_user
     and date_trunc('month', created_at at time zone 'Asia/Jerusalem') = date_trunc('month', now() at time zone 'Asia/Jerusalem')
$function$;

revoke all on function public.ai_claim(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ai_claim(uuid, text, text) to service_role;
revoke all on function public.ai_finish(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ai_finish(uuid, text, text, text) to service_role;
revoke all on function public.ai_spent(uuid) from public, anon, authenticated;
grant execute on function public.ai_spent(uuid) to service_role;
revoke all on function public.ai_usage(date, date) from public, anon;
grant execute on function public.ai_usage(date, date) to authenticated, service_role;

-- The owner's hint requests that are still waiting move onto the list. Only the owner's: any signed-in
-- user can write their own hint_requests rows, and a row here is a call on the owner's key.
insert into public.ai_requests (user_id, kind, dedupe, subject, requested_at)
select r.user_id, 'hints', r.course_code || '|' || r.semester || '|' || r.n,
       jsonb_build_object('course', r.course_code, 'semester', r.semester, 'n', r.n), r.requested_at
  from public.hint_requests r
  join public.profiles p on p.id = r.user_id and p.is_admin
 where r.error is null
   and not exists (select 1 from public.assignment_hints h
                    where h.user_id = r.user_id and h.course_code = r.course_code and h.semester = r.semester and h.n = r.n)
on conflict do nothing;
