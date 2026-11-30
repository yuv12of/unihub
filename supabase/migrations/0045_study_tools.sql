-- 0045 study tools for file assignments (ממ"ן): graduated hints and proof review.
-- Both are written by the owner's scheduled Claude task (docs/scheduled-tasks.md); the site only
-- reads them, opens one more hint, asks for a review, and ticks a comment as handled.
-- Idempotent. Applied to the live project on 30.11.2026 (one apply_migration call).

-- Hints for one part of an assignment, from the gentlest nudge to the key idea. Never a solution.
create table if not exists public.assignment_hints (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_code text not null check (course_code ~ '^\d{5}$'),
  semester text not null,
  n text not null check (n ~ '^\d{1,3}$'),
  -- the part as the sheet lists it: "1", "2א", "3ב(1)"
  part text not null check (part ~ '^\d{1,2}([א-מ](\(\d\))?)?$'),
  -- what the part is about ("סדרות מונוטוניות, משפט 3.18"), for the list to review before the exam
  topic text check (topic is null or length(topic) <= 200),
  -- ["nudge", "direction", "key idea"]: 1 to 4 short texts
  levels jsonb not null check (jsonb_typeof(levels) = 'array' and jsonb_array_length(levels) between 1 and 4),
  -- how many of them I opened, and when I opened the last one
  revealed integer not null default 0 check (revealed between 0 and 4),
  revealed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, course_code, semester, n, part)
);
alter table public.assignment_hints enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'assignment_hints' and policyname = 'own assignment hints') then
    create policy "own assignment hints" on public.assignment_hints for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;

-- "Write hints for this assignment": recorded the first time the hints tab is opened on an
-- assignment that has none. The site adds a link to the sheet that lasts a week (the scheduled
-- task has no access to the private bucket) and the sheet's part keys, so the hints are written
-- under exactly the keys the site shows.
create table if not exists public.hint_requests (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_code text not null check (course_code ~ '^\d{5}$'),
  semester text not null,
  n text not null check (n ~ '^\d{1,3}$'),
  parts text[] not null default '{}',
  sheet_url text check (sheet_url is null or sheet_url ~ '^https://'),
  sheet_url_at timestamptz,
  -- why the task couldn't write them (it couldn't download the sheet), shown in the tab
  error text check (error is null or length(error) <= 300),
  requested_at timestamptz not null default now(),
  primary key (user_id, course_code, semester, n)
);
alter table public.hint_requests enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'hint_requests' and policyname = 'own hint requests') then
    create policy "own hint requests" on public.hint_requests for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;

-- A request to read my handwritten solution and comment on it. The solution is a PDF I upload for
-- the review (exported from Notability): the scheduled task can't open Google Drive, where the
-- synced notes live, so it gets a week-long link to this copy.
create table if not exists public.proof_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  course_code text not null check (course_code ~ '^\d{5}$'),
  semester text not null,
  n text not null check (n ~ '^\d{1,3}$'),
  -- the uploaded copy in the 'assignment-files' bucket, its name, and the week-long link to it
  solution_path text not null,
  solution_name text not null check (length(solution_name) between 1 and 200),
  solution_url text check (solution_url is null or solution_url ~ '^https://'),
  -- my synced Notability solution at that moment, to tell later that it changed since
  note_id uuid references public.notes (id) on delete set null,
  note_modified_at timestamptz,
  -- a week-long link to the question sheet, for the scheduled task (null: no sheet of its own)
  sheet_url text check (sheet_url is null or sheet_url ~ '^https://'),
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  summary text check (summary is null or length(summary) <= 1000),
  error text check (error is null or length(error) <= 300),
  requested_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists proof_reviews_by_assignment on public.proof_reviews (user_id, course_code, semester, n, requested_at desc);
alter table public.proof_reviews enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'proof_reviews' and policyname = 'own proof reviews') then
    create policy "own proof reviews" on public.proof_reviews for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;

-- One comment of a review: where (part, page, the line as written), what kind, and the comment.
create table if not exists public.proof_review_comments (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.proof_reviews (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  position integer not null default 0,
  part text check (part is null or part ~ '^\d{1,2}([א-מ](\(\d\))?)?$'),
  page integer check (page is null or page between 1 and 500),
  line text check (line is null or length(line) <= 300),
  -- gap: a step that isn't justified; notation: how it is written; citation: a theorem that is
  -- missing, misnumbered or used without its conditions; slip: arithmetic or copying; ok: fine
  tag text not null check (tag in ('gap', 'notation', 'citation', 'slip', 'ok')),
  comment text not null check (length(comment) between 1 and 600),
  resolved boolean not null default false
);
create index if not exists proof_review_comments_by_review on public.proof_review_comments (review_id, position);
alter table public.proof_review_comments enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'proof_review_comments' and policyname = 'own proof review comments') then
    create policy "own proof review comments" on public.proof_review_comments for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;
