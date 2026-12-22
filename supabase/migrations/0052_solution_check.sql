-- 0052: solution check with a grade estimate and a fix list (study desk, part 2).
-- An upload in the "בדיקה" tab is a proof_reviews row plus a 'check' request on the AI list (0051).
-- Additive and idempotent: older reviews stay as they are, without an estimate.

alter table public.ai_requests drop constraint if exists ai_requests_kind_check;
alter table public.ai_requests add constraint ai_requests_kind_check check (kind in ('hints', 'check'));

alter table public.proof_reviews
  -- the sheet's parts with their question's printed points: [{"part": "2א", "points": 20}], points null when not printed
  add column if not exists sheet_parts jsonb not null default '[]'::jsonb check (jsonb_typeof(sheet_parts) = 'array'),
  -- what was already read and paid for, when a check needs more than one run
  add column if not exists draft jsonb,
  -- [{"part", "state", "low", "high", "printed"}]: low / high = percent of the part's points likely lost
  add column if not exists result jsonb check (result is null or jsonb_typeof(result) = 'array');

alter table public.proof_review_comments
  -- percent of the part's points this probably costs; null in older reviews
  add column if not exists lost integer check (lost is null or lost between 0 and 100),
  -- false: only one of the two looks found it ("כדאי לבדוק")
  add column if not exists sure boolean not null default true;
alter table public.proof_review_comments drop constraint if exists proof_review_comments_tag_check;
alter table public.proof_review_comments add constraint proof_review_comments_tag_check
  check (tag in ('wrong', 'gap', 'notation', 'citation', 'slip', 'missing', 'ok'));
