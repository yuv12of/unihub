-- 0046 my own changes to university meetings (src/lib/eventEdit.ts, src/app/eventEditActions.ts).
-- When the university moves, shortens or cancels one meeting, I can fix that one meeting by hand.
-- The change is written to the event row itself, so the planner, the reminders, the feed and the
-- meetup pages see it without knowing about edits. It is also kept in event_edits, with what the
-- university's calendar said at the time, for two reasons:
--   * a calendar sync that deletes and re-inserts its rows (Opal) gets the change put back by a trigger;
--   * "back to the original time" needs the original.
-- If the calendar itself later changes that meeting, its new version wins and the edit is dropped.
-- Idempotent. Applied to the live project on 30.11.2026 (one apply_migration call) and self-checked there in a rolled-back block.

create table if not exists public.event_edits (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (source in ('sheilta', 'opal', 'mail')),
  external_id text not null,
  -- the calendar's version when I first changed the meeting
  orig_date date not null,
  orig_start text,
  orig_end text,
  orig_location text,
  orig_cancelled boolean not null default false,
  -- my version
  date date not null,
  start_time text check (start_time is null or start_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  end_time text check (end_time is null or end_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  location text check (location is null or length(location) <= 200),
  cancelled boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, source, external_id)
);
alter table public.event_edits enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'event_edits' and policyname = 'own event edits') then
    create policy "own event edits" on public.event_edits for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end $$;

-- A synced event that comes back (insert) gets my change again, as long as the calendar still says
-- what it said when I made the change. Runs only for synced rows that have an id from their source.
create or replace function public.user_events_keep_edit()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare ed public.event_edits;
begin
  select * into ed from public.event_edits
  where user_id = new.user_id and source = new.source and external_id = new.external_id;
  if not found then return new; end if;
  if new.date = ed.orig_date and new.start_time is not distinct from ed.orig_start and new.end_time is not distinct from ed.orig_end then
    new.date := ed.date;
    new.start_time := ed.start_time;
    new.end_time := ed.end_time;
    if ed.location is distinct from ed.orig_location then new.location := ed.location; end if;
    new.cancelled := ed.cancelled;
  else
    delete from public.event_edits
    where user_id = new.user_id and source = new.source and external_id = new.external_id;
  end if;
  return new;
end $function$;
revoke execute on function public.user_events_keep_edit() from public, anon, authenticated;

drop trigger if exists user_events_keep_edit on public.user_events;
create trigger user_events_keep_edit
  before insert on public.user_events
  for each row
  when (new.source in ('sheilta', 'opal', 'mail') and new.external_id is not null)
  execute function public.user_events_keep_edit();

-- Change one of my university meetings: the event row and its edit record in one step.
-- Setting it back to exactly the calendar's version removes the record.
-- Notes and files of a course meeting are stored by course + date, so they follow a change of day.
create or replace function public.event_edit_set(p_event uuid, p_date date, p_start text, p_end text, p_location text, p_cancelled boolean)
 returns void
 language plpgsql
 set search_path to ''
as $function$
declare
  uid uuid := (select auth.uid());
  ev public.user_events;
  ed public.event_edits;
  ext text;
begin
  select * into ev from public.user_events where id = p_event and user_id = uid for update;
  if not found or ev.source not in ('sheilta', 'opal', 'mail') then raise exception 'not found'; end if;
  ext := coalesce(ev.external_id, 'edit:' || ev.id::text);

  select * into ed from public.event_edits where user_id = uid and source = ev.source and external_id = ext;
  if not found then
    ed.orig_date := ev.date;
    ed.orig_start := ev.start_time;
    ed.orig_end := ev.end_time;
    ed.orig_location := ev.location;
    ed.orig_cancelled := ev.cancelled;
  elsif ed.location is not distinct from ed.orig_location and p_location is not distinct from ev.location then
    -- I never set a place of my own and am not setting one now: the row's place is still the calendar's
    ed.orig_location := ev.location;
  end if;

  if p_date = ed.orig_date and p_start is not distinct from ed.orig_start and p_end is not distinct from ed.orig_end
     and p_location is not distinct from ed.orig_location and p_cancelled = ed.orig_cancelled then
    delete from public.event_edits where user_id = uid and source = ev.source and external_id = ext;
  else
    insert into public.event_edits (user_id, source, external_id, orig_date, orig_start, orig_end, orig_location, orig_cancelled, date, start_time, end_time, location, cancelled)
    values (uid, ev.source, ext, ed.orig_date, ed.orig_start, ed.orig_end, ed.orig_location, ed.orig_cancelled, p_date, p_start, p_end, p_location, p_cancelled)
    on conflict (user_id, source, external_id) do update
      set orig_location = excluded.orig_location,
          date = excluded.date, start_time = excluded.start_time, end_time = excluded.end_time,
          location = excluded.location, cancelled = excluded.cancelled, updated_at = now();
  end if;

  update public.user_events
  set date = p_date, start_time = p_start, end_time = p_end, location = p_location, cancelled = p_cancelled, external_id = ext
  where id = ev.id;

  if ev.kind = 'tutorial' and ev.course_code is not null and p_date <> ev.date
     and not exists (select 1 from public.user_events x
                     where x.user_id = uid and x.kind = 'tutorial' and x.course_code = ev.course_code and x.date = ev.date and x.id <> ev.id) then
    update public.meetup_notes n set date = p_date
    where n.user_id = uid and n.course_code = ev.course_code and n.date = ev.date
      and not exists (select 1 from public.meetup_notes t where t.user_id = uid and t.course_code = ev.course_code and t.date = p_date);
    update public.meetup_files f set date = p_date
    where f.user_id = uid and f.course_code = ev.course_code and f.date = ev.date;
  end if;
end $function$;

-- Back to what the university's calendar says.
create or replace function public.event_edit_clear(p_event uuid)
 returns void
 language plpgsql
 set search_path to ''
as $function$
declare
  uid uuid := (select auth.uid());
  ev public.user_events;
  ed public.event_edits;
begin
  select * into ev from public.user_events where id = p_event and user_id = uid;
  if not found then raise exception 'not found'; end if;
  select * into ed from public.event_edits where user_id = uid and source = ev.source and external_id = ev.external_id;
  if not found then return; end if;
  perform public.event_edit_set(p_event, ed.orig_date, ed.orig_start, ed.orig_end, ed.orig_location, ed.orig_cancelled);
end $function$;

revoke execute on function public.event_edit_set(uuid, date, text, text, text, boolean) from public, anon;
revoke execute on function public.event_edit_clear(uuid) from public, anon;
grant execute on function public.event_edit_set(uuid, date, text, text, text, boolean) to authenticated;
grant execute on function public.event_edit_clear(uuid) to authenticated;
