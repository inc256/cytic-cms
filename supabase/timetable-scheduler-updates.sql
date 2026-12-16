-- Add role-scoped visibility and completion tracking to timetable plans.
-- Run after supabase/timetable.sql. If notifications are installed, run
-- supabase/notifications.sql first so timetable notifications are synchronized.

do $$
begin
  if to_regclass('public.cms_timetable_events') is null then
    raise exception 'Run supabase/timetable.sql first.';
  end if;
  if to_regprocedure('public.has_cms_role(text[])') is null then
    raise exception 'Install supabase/rbac.sql first.';
  end if;
end;
$$;

alter table public.cms_timetable_events
  add column if not exists audience_roles text[] not null default array[
    'CEO', 'INVESTOR', 'PARTNER', 'CONTENT EDITOR', 'FINANCE', 'SECRETARY', 'DESIGNER'
  ],
  add column if not exists is_completed boolean not null default false;

alter table public.cms_timetable_events
  drop constraint if exists cms_timetable_audience_roles_valid;
alter table public.cms_timetable_events
  add constraint cms_timetable_audience_roles_valid
  check (
    cardinality(audience_roles) > 0
    and audience_roles <@ array[
      'CEO', 'INVESTOR', 'PARTNER', 'CONTENT EDITOR', 'FINANCE', 'SECRETARY', 'DESIGNER'
    ]::text[]
  );

create index if not exists cms_timetable_events_audience_roles_idx
  on public.cms_timetable_events using gin (audience_roles);

drop policy if exists "Signed-in users can read pinned timetable events"
  on public.cms_timetable_events;
create policy "Signed-in users can read pinned timetable events"
  on public.cms_timetable_events for select to authenticated
  using (
    public.has_cms_role(array[
      'CEO', 'INVESTOR', 'PARTNER', 'CONTENT EDITOR', 'FINANCE', 'SECRETARY', 'DESIGNER'
    ])
    and (
      public.has_cms_role(audience_roles)
      or public.has_cms_role(array['CEO'])
    )
    and (is_pinned or public.has_cms_role(array['CEO']))
  );

create or replace function public.claim_cms_timetable_reminders()
returns setof public.cms_timetable_events
language sql
security definer
set search_path = ''
as $$
  with due_events as (
    select events.id
    from public.cms_timetable_events as events
    where events.is_pinned
      and not events.is_completed
      and events.reminder_sent_at is null
      and events.activity_date <= (timezone('Africa/Kampala', now()))::date
      and (
        events.reminder_claimed_at is null
        or events.reminder_claimed_at < now() - interval '10 minutes'
      )
    order by events.activity_date, events.created_at
    limit 50
    for update skip locked
  )
  update public.cms_timetable_events as events
  set reminder_claimed_at = now()
  from due_events
  where events.id = due_events.id
  returning events.*;
$$;

revoke all on function public.claim_cms_timetable_reminders() from public, anon, authenticated;
grant execute on function public.claim_cms_timetable_reminders() to service_role;

create or replace function public.sync_cms_timetable_notification_audience()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_id text;
  event_is_pinned boolean;
  event_audience_roles text[];
  notification_roles text[];
begin
  if tg_op = 'DELETE' then
    event_id := old.id::text;
    event_is_pinned := old.is_pinned;
    event_audience_roles := old.audience_roles;
  else
    event_id := new.id::text;
    event_is_pinned := new.is_pinned;
    event_audience_roles := new.audience_roles;
  end if;

  if event_is_pinned then
    select array_agg(distinct role)
      into notification_roles
      from unnest(event_audience_roles || array['CEO']) as audience(role);
  else
    notification_roles := array['CEO'];
  end if;

  update public.cms_notifications as notifications
  set audience_roles = notification_roles
  where notifications.source_table = 'cms_timetable_events'
    and notifications.source_id = event_id;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_cms_timetable_notification_audience()
  from public, anon, authenticated;

drop trigger if exists cms_timetable_sync_notification_audience
  on public.cms_timetable_events;

do $$
begin
  if to_regclass('public.cms_notifications') is not null then
    execute '
      create trigger cms_timetable_sync_notification_audience
      after insert or update or delete on public.cms_timetable_events
      for each row
      execute function public.sync_cms_timetable_notification_audience()
    ';

    update public.cms_notifications as saved
    set audience_roles = array['CEO']
    where saved.source_table = 'cms_timetable_events'
      and not exists (
        select 1
        from public.cms_timetable_events as events
        where saved.source_id = events.id::text
      );

    update public.cms_notifications as saved
    set audience_roles = case
      when events.is_pinned then array(
        select distinct role
        from unnest(events.audience_roles || array['CEO']) as audience(role)
      )
      else array['CEO']
    end
    from public.cms_timetable_events as events
    where saved.source_table = 'cms_timetable_events'
      and saved.source_id = events.id::text;
  end if;
end;
$$;
