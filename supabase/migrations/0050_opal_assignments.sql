-- 0050 Opal assignments: what Opal's assignment system says about each of my assignments, synced by the
-- Unihub bookmark on Opal (lib/opalScript → /checked/receive → app/opalActions): the assignment's own page,
-- its status (checked | checking | wait | submitted | notsubmitted | other), the grade, and the points per question.
-- Idempotent. One policy, in its own block (the live database cancels combined statements).

create table if not exists public.opal_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_code text not null check (course_code ~ '^\d{5}$'),
  semester text not null,
  n text not null check (n ~ '^\d{1,3}$'),
  kind text not null check (kind in ('file', 'online')),
  url text check (url is null or url ~ '^https://opal\.openu\.ac\.il/mod/(ouilassign|quiz)/view\.php\?id=\d+$'),
  status text not null default 'other' check (status in ('checked', 'checking', 'wait', 'submitted', 'notsubmitted', 'other')),
  grade integer check (grade is null or grade between 0 and 100),
  -- "מרכיבי הציון": [{ "name": "שאלה 1", "points": 15 }, …]
  parts jsonb not null default '[]'::jsonb check (jsonb_typeof(parts) = 'array' and jsonb_array_length(parts) <= 20),
  synced_at timestamptz not null default now(),
  unique (user_id, course_code, semester, n)
);
alter table public.opal_assignments enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'opal_assignments' and policyname = 'own opal assignments') then
    create policy "own opal assignments" on public.opal_assignments for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;
