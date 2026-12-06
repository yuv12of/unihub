-- 0047 unit practice (docs/superpowers/specs/2026-12-06-unit-practice-design.md).
-- Content (units, knowledge items, questions, parts, checkpoints) is shared: every approved user can
-- read it; it is written only by scripts/practice-seed.mjs (service role / SQL editor) and by the
-- owner's 05:25 task (follow-ups). Progress, grades and reviews are per user (owner RLS).
-- Ids are stable across re-seeds (natural-key upserts), so user rows reference them with cascade.
-- Idempotent.

create table if not exists public.practice_units (
  id uuid primary key default gen_random_uuid(),
  course_code text not null check (course_code ~ '^\d{5}$'),
  unit integer not null check (unit between 0 and 99),
  title text not null check (length(title) between 1 and 200),
  chapter_match text,
  pass_pct integer not null default 80 check (pass_pct between 1 and 100),
  position integer not null default 0,
  unique (course_code, unit)
);

create table if not exists public.knowledge_items (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.practice_units (id) on delete cascade,
  position integer not null,
  kind text not null check (kind in ('mcq', 'truefalse', 'recall')),
  prompt text not null,
  options jsonb,
  answer jsonb not null,
  explanation text not null,
  ref text,
  unique (unit_id, position)
);

create table if not exists public.practice_questions (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.practice_units (id) on delete cascade,
  -- authored questions 1–99; follow-ups written overnight from 101 up
  n integer not null check (n between 1 and 999),
  style text not null check (style in ('maman', 'exam')),
  title text not null,
  intro text not null default '',
  difficulty integer not null default 2 check (difficulty between 1 and 3),
  parent_id uuid references public.practice_questions (id) on delete set null,
  source text not null default 'authored' check (source in ('authored', 'followup')),
  created_at timestamptz not null default now(),
  unique (unit_id, n)
);

create table if not exists public.practice_parts (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.practice_questions (id) on delete cascade,
  label text not null check (length(label) between 1 and 8),
  position integer not null default 0,
  prompt text not null,
  solution text not null,
  checklist jsonb not null default '[]' check (jsonb_typeof(checklist) = 'array'),
  points integer not null default 0,
  unique (question_id, label)
);

create table if not exists public.practice_checkpoints (
  id uuid primary key default gen_random_uuid(),
  part_id uuid not null references public.practice_parts (id) on delete cascade,
  position integer not null,
  prompt text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array'),
  answer integer not null,
  explanation text not null,
  nudge text not null,
  unique (part_id, position)
);

-- per user ------------------------------------------------------------------------------------

-- one sitting of a unit's knowledge check; completed_at is set when every item has an answer
create table if not exists public.knowledge_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  unit_id uuid not null references public.practice_units (id) on delete cascade,
  total integer,
  correct integer,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists knowledge_runs_by_unit on public.knowledge_runs (user_id, unit_id, started_at desc);

create table if not exists public.knowledge_answers (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  run_id uuid not null references public.knowledge_runs (id) on delete cascade,
  item_id uuid not null references public.knowledge_items (id) on delete cascade,
  correct boolean not null,
  created_at timestamptz not null default now(),
  primary key (run_id, item_id)
);

create table if not exists public.checkpoint_picks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  checkpoint_id uuid not null references public.practice_checkpoints (id) on delete cascade,
  option integer not null,
  correct boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists checkpoint_picks_by_user on public.checkpoint_picks (user_id, checkpoint_id);

-- "ניסיתי": the solution of a part opens after this (and after its checkpoints)
create table if not exists public.part_attempts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  part_id uuid not null references public.practice_parts (id) on delete cascade,
  attempted_at timestamptz not null default now(),
  primary key (user_id, part_id)
);

create table if not exists public.part_grades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  part_id uuid not null references public.practice_parts (id) on delete cascade,
  grade text not null check (grade in ('full', 'partial', 'none')),
  checklist_ticks integer[] not null default '{}',
  note text check (note is null or length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists part_grades_by_user on public.part_grades (user_id, part_id, created_at desc);

-- a request for the 05:25 task to read my handwritten solution (Notability note by name, or an upload)
create table if not exists public.practice_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  question_id uuid not null references public.practice_questions (id) on delete cascade,
  note_name text not null check (length(note_name) between 1 and 200),
  note_id uuid references public.notes (id) on delete set null,
  solution_path text,
  solution_url text check (solution_url is null or solution_url ~ '^https://'),
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  summary text check (summary is null or length(summary) <= 1500),
  error text check (error is null or length(error) <= 300),
  requested_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists practice_reviews_by_question on public.practice_reviews (user_id, question_id, requested_at desc);

create table if not exists public.practice_review_comments (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.practice_reviews (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  position integer not null default 0,
  part_label text,
  tag text not null check (tag in ('gap', 'notation', 'citation', 'slip', 'ok', 'wrong')),
  comment text not null check (length(comment) between 1 and 800),
  -- the corrected step: allowed here, this is practice and not an assignment to submit
  fix text check (fix is null or length(fix) <= 1500),
  resolved boolean not null default false
);
create index if not exists practice_review_comments_by_review on public.practice_review_comments (review_id, position);

-- RLS ------------------------------------------------------------------------------------------

alter table public.practice_units enable row level security;
alter table public.knowledge_items enable row level security;
alter table public.practice_questions enable row level security;
alter table public.practice_parts enable row level security;
alter table public.practice_checkpoints enable row level security;
alter table public.knowledge_runs enable row level security;
alter table public.knowledge_answers enable row level security;
alter table public.checkpoint_picks enable row level security;
alter table public.part_attempts enable row level security;
alter table public.part_grades enable row level security;
alter table public.practice_reviews enable row level security;
alter table public.practice_review_comments enable row level security;

-- Content: read for approved users (public.is_approved()). Solutions and checkpoint answers are in the
-- same tables; the app strips them until a part is attempted (lib/unitPracticeData) and checks picks on
-- the server, which is a study aid, not a secret. (Live: replaced the first "using (true)" version 6.12.2026.)
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'practice_units' and policyname = 'read practice units') then
    create policy "read practice units" on public.practice_units for select to authenticated using (public.is_approved());
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'knowledge_items' and policyname = 'read knowledge items') then
    create policy "read knowledge items" on public.knowledge_items for select to authenticated using (public.is_approved());
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'practice_questions' and policyname = 'read practice questions') then
    create policy "read practice questions" on public.practice_questions for select to authenticated using (public.is_approved());
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'practice_parts' and policyname = 'read practice parts') then
    create policy "read practice parts" on public.practice_parts for select to authenticated using (public.is_approved());
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'practice_checkpoints' and policyname = 'read practice checkpoints') then
    create policy "read practice checkpoints" on public.practice_checkpoints for select to authenticated using (public.is_approved());
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'knowledge_runs' and policyname = 'own knowledge runs') then
    create policy "own knowledge runs" on public.knowledge_runs for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'knowledge_answers' and policyname = 'own knowledge answers') then
    create policy "own knowledge answers" on public.knowledge_answers for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'checkpoint_picks' and policyname = 'own checkpoint picks') then
    create policy "own checkpoint picks" on public.checkpoint_picks for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'part_attempts' and policyname = 'own part attempts') then
    create policy "own part attempts" on public.part_attempts for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'part_grades' and policyname = 'own part grades') then
    create policy "own part grades" on public.part_grades for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'practice_reviews' and policyname = 'own practice reviews') then
    create policy "own practice reviews" on public.practice_reviews for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'practice_review_comments' and policyname = 'own practice review comments') then
    create policy "own practice review comments" on public.practice_review_comments for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;
