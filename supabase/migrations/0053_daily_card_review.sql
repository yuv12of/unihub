-- Daily review dose: remember when a card was last reviewed, and give the morning email
-- the due and reviewed-today counts per course (lib/cardDose.ts splits the dose).

alter table public.cards add column if not exists reviewed_at timestamptz;
create index if not exists cards_user_reviewed_at on public.cards (user_id, reviewed_at);

create or replace function public.private_feed(p_token text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare uid uuid;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select t.user_id into uid from public.ingest_tokens t where t.token = p_token;
  if uid is null then return null; end if;
  return public._feed_for(uid) || jsonb_build_object(
    'mails', coalesce((select jsonb_agg(jsonb_build_object('subject', m.subject, 'summary', m.summary, 'category', m.category, 'received_at', m.received_at) order by m.received_at desc)
                       from public.mails m where m.user_id = uid and m.received_at > now() - interval '36 hours'), '[]'::jsonb),
    'cards_due', (select count(*) from public.cards c where c.user_id = uid and c.due_at <= now()),
    'cards_due_by_course', coalesce((select jsonb_object_agg(x.course_code, x.n) from (
        select c.course_code, count(*) as n from public.cards c
        where c.user_id = uid and c.due_at <= now() group by c.course_code) x), '{}'::jsonb),
    'cards_reviewed_today', coalesce((select jsonb_object_agg(x.course_code, x.n) from (
        select c.course_code, count(*) as n from public.cards c
        where c.user_id = uid
          and c.reviewed_at >= (date_trunc('day', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem')
        group by c.course_code) x), '{}'::jsonb),
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                               from public.push_subscriptions s where s.user_id = uid), '[]'::jsonb)
  );
end; $function$;
