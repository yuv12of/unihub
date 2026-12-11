-- 0049 checked assignments: the tutor's checked PDF of a ממ"ן and its notes per question.
-- The grading mail opens a row (checked_open, called by /api/ingest/mail with the ingest token);
-- the file arrives from the bookmark or the Shortcut (lib/checkedAttach); the owner's 05:25 task reads
-- it and writes checked_notes (docs/scheduled-tasks.md, step 9). Owner only for now.
-- Idempotent. One policy per table, each in its own block (the live database cancels combined statements).

create table if not exists public.checked_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_code text not null check (course_code ~ '^\d{5}$'),
  semester text not null,
  n text not null check (n ~ '^\d{1,3}$'),
  -- from the grade letter; null when the file came before the mail
  grade integer check (grade is null or grade between 0 and 100),
  gmail_id text,
  status text not null default 'waiting_file' check (status in ('waiting_file', 'pending', 'done', 'failed')),
  -- the checked PDF in the 'assignment-files' bucket, its name, and a week-long link for the task
  file_path text,
  file_name text check (file_name is null or length(file_name) <= 200),
  file_url text check (file_url is null or file_url ~ '^https://'),
  -- a week-long link to the question sheet, so the task can name the parts
  sheet_url text check (sheet_url is null or sheet_url ~ '^https://'),
  error text check (error is null or length(error) <= 300),
  created_at timestamptz not null default now(),
  file_at timestamptz,
  done_at timestamptz,
  unique (user_id, course_code, semester, n)
);
alter table public.checked_assignments enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'checked_assignments' and policyname = 'own checked assignments') then
    create policy "own checked assignments" on public.checked_assignments for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;

-- One remark of the tutor: where (part, page, my line), how many points, what kind, the tutor's words
-- as written, and Claude's short "what to learn from this" (kept apart from the tutor's words).
create table if not exists public.checked_notes (
  id uuid primary key default gen_random_uuid(),
  checked_id uuid not null references public.checked_assignments (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  position integer not null default 0,
  part text check (part is null or part ~ '^\d{1,2}([א-מ](\(\d\))?)?$'),
  page integer check (page is null or page between 1 and 500),
  points_lost numeric(5, 1) check (points_lost is null or points_lost between 0 and 100),
  tutor_note text not null check (length(tutor_note) between 1 and 600),
  my_line text check (my_line is null or length(my_line) <= 300),
  kind text not null check (kind in ('mistake', 'missing', 'presentation', 'praise')),
  takeaway text check (takeaway is null or length(takeaway) <= 400),
  understood boolean not null default false,
  -- the stuck point this mistake opened (the task writes it), so "הבנתי" resolves exactly that one
  stuck_point_id uuid references public.stuck_points (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists checked_notes_by_checked on public.checked_notes (checked_id, position);
alter table public.checked_notes enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'checked_notes' and policyname = 'own checked notes') then
    create policy "own checked notes" on public.checked_notes for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;

-- The grading mail: open the row (or fill in the grade of a row the file already opened).
-- True only when a new row was made, so the mail route pushes "go fetch the notes" once.
create or replace function public.checked_open(p_token text, p_semester text, p_course text, p_n text, p_grade integer, p_gmail_id text)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare uid uuid; fresh boolean;
begin
  select t.user_id into uid from public.ingest_tokens t where t.token = p_token;
  if uid is null then raise exception 'bad token'; end if;
  if not coalesce((select p.is_admin from public.profiles p where p.id = uid), false) then return false; end if;
  if p_course !~ '^\d{5}$' or p_n !~ '^\d{1,3}$' or (p_grade is not null and p_grade not between 0 and 100) then return false; end if;
  insert into public.checked_assignments (user_id, course_code, semester, n, grade, gmail_id)
  values (uid, p_course, p_semester, p_n, p_grade, p_gmail_id)
  on conflict (user_id, course_code, semester, n) do update
    set grade = coalesce(excluded.grade, public.checked_assignments.grade),
        gmail_id = coalesce(public.checked_assignments.gmail_id, excluded.gmail_id)
  returning (xmax = 0) into fresh;
  return fresh;
end $function$;

grant execute on function public.checked_open(p_token text, p_semester text, p_course text, p_n text, p_grade integer, p_gmail_id text) to anon, authenticated, service_role;
