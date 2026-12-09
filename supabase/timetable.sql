-- CEO-managed timetable and per-device web push subscriptions.
-- Run after supabase/rbac.sql and supabase/user-management.sql.

do $$
begin
  if to_regclass('public.cms_user_roles') is null
    or to_regprocedure('public.has_cms_role(text[])') is null then
    raise exception 'Install supabase/rbac.sql first.';
  end if;
  if to_regclass('auth.users') is null then
    raise exception 'Supabase Auth is not installed.';
  end if;
end;
$$;

create table if not exists public.cms_timetable_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text,
  activity_date date not null,
  is_pinned boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  reminder_claimed_at timestamptz,
  reminder_sent_at timestamptz,
  constraint cms_timetable_description_length
    check (description is null or char_length(description) <= 2000)
);

create index if not exists cms_timetable_events_date_idx
  on public.cms_timetable_events (activity_date, created_at);

alter table public.cms_timetable_events enable row level security;
revoke all on public.cms_timetable_events from public, anon;
grant select, insert, update, delete on public.cms_timetable_events to authenticated;
grant update (reminder_claimed_at, reminder_sent_at)
  on public.cms_timetable_events to service_role;

drop policy if exists "Signed-in users can read pinned timetable events"
  on public.cms_timetable_events;
create policy "Signed-in users can read pinned timetable events"
  on public.cms_timetable_events for select to authenticated
  using (
    public.has_cms_role(array[
      'CEO', 'INVESTOR', 'PARTNER', 'CONTENT EDITOR', 'FINANCE', 'SECRETARY', 'DESIGNER'
    ])
    and (is_pinned or public.has_cms_role(array['CEO']))
  );

drop policy if exists "CEO can create timetable events"
  on public.cms_timetable_events;
create policy "CEO can create timetable events"
  on public.cms_timetable_events for insert to authenticated
  with check (
    public.has_cms_role(array['CEO'])
    and created_by = (select auth.uid())
  );

drop policy if exists "CEO can update timetable events"
  on public.cms_timetable_events;
create policy "CEO can update timetable events"
  on public.cms_timetable_events for update to authenticated
  using (public.has_cms_role(array['CEO']))
  with check (public.has_cms_role(array['CEO']));

drop policy if exists "CEO can delete timetable events"
  on public.cms_timetable_events;
create policy "CEO can delete timetable events"
  on public.cms_timetable_events for delete to authenticated
  using (public.has_cms_role(array['CEO']));

create table if not exists public.cms_push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  updated_at timestamptz not null default now()
);

create index if not exists cms_push_subscriptions_user_idx
  on public.cms_push_subscriptions (user_id);

alter table public.cms_push_subscriptions enable row level security;
revoke all on public.cms_push_subscriptions from public, anon;
grant select, insert, update, delete on public.cms_push_subscriptions to authenticated;
grant select, delete on public.cms_push_subscriptions to service_role;

drop policy if exists "Users can manage their own push subscriptions"
  on public.cms_push_subscriptions;
create policy "Users can manage their own push subscriptions"
  on public.cms_push_subscriptions for all to authenticated
  using (
    user_id = (select auth.uid())
    and public.has_cms_role(array[
      'CEO', 'INVESTOR', 'PARTNER', 'CONTENT EDITOR', 'FINANCE', 'SECRETARY', 'DESIGNER'
    ])
  )
  with check (
    user_id = (select auth.uid())
    and public.has_cms_role(array[
      'CEO', 'INVESTOR', 'PARTNER', 'CONTENT EDITOR', 'FINANCE', 'SECRETARY', 'DESIGNER'
    ])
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
