-- 0048: at most one waiting practice review per question (latest upload wins; lib/practiceAttach).
-- Two uploads at the same moment can't both create a waiting review: the second insert fails on this
-- index and updates the waiting one instead. Checked before applying: no duplicates existed (7.12.2026).
create unique index if not exists practice_reviews_one_pending
  on public.practice_reviews (user_id, question_id)
  where status = 'pending';
