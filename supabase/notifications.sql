-- Persistent, role-scoped notification feed for notices and site activity.
-- Run after the CMS roles and the source tables have been installed.

do $$
begin
  if to_regprocedure('public.has_cms_role(text[])') is null then
    raise exception 'Install the CMS role policies before supabase/notifications.sql.';
  end if;
  if to_regclass('auth.users') is null then
    raise exception 'Supabase Auth is not installed.';
  end if;
end;
$$;

create table if not exists public.cms_notifications (
  id uuid primary key default gen_random_uuid(),
  source_table text not null,
  source_id text not null,
  event_type text not null,
  title text not null,
  message text,
  href text,
  audience_roles text[] not null,
  created_at timestamptz not null default now()
);

create index if not exists cms_notifications_created_at_idx
  on public.cms_notifications (created_at desc);
create index if not exists cms_notifications_audience_roles_idx
  on public.cms_notifications using gin (audience_roles);
create index if not exists cms_notifications_source_idx
  on public.cms_notifications (source_table, source_id);

alter table public.cms_notifications enable row level security;
revoke all on public.cms_notifications from public, anon;
grant select on public.cms_notifications to authenticated;

drop policy if exists "Users can read notifications for their CMS roles"
  on public.cms_notifications;
create policy "Users can read notifications for their CMS roles"
  on public.cms_notifications for select to authenticated
  using (public.has_cms_role(audience_roles));

create table if not exists public.cms_notification_reads (
  notification_id uuid not null references public.cms_notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);

create index if not exists cms_notification_reads_user_idx
  on public.cms_notification_reads (user_id, read_at desc);

alter table public.cms_notification_reads enable row level security;
revoke all on public.cms_notification_reads from public, anon;
grant select, insert, update on public.cms_notification_reads to authenticated;

drop policy if exists "Users can read their notification receipts"
  on public.cms_notification_reads;
create policy "Users can read their notification receipts"
  on public.cms_notification_reads for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.cms_notifications as notifications
      where notifications.id = notification_id
        and public.has_cms_role(notifications.audience_roles)
    )
  );

drop policy if exists "Users can mark their notifications as read"
  on public.cms_notification_reads;
create policy "Users can mark their notifications as read"
  on public.cms_notification_reads for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.cms_notifications as notifications
      where notifications.id = notification_id
        and public.has_cms_role(notifications.audience_roles)
    )
  );

drop policy if exists "Users can update their notification receipts"
  on public.cms_notification_reads;
create policy "Users can update their notification receipts"
  on public.cms_notification_reads for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.cms_notifications as notifications
      where notifications.id = notification_id
        and public.has_cms_role(notifications.audience_roles)
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.cms_notifications as notifications
      where notifications.id = notification_id
        and public.has_cms_role(notifications.audience_roles)
    )
  );

create or replace function public.capture_cms_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  payload jsonb;
  previous_payload jsonb;
  roles text[];
  source_label text;
  source_id text;
  event_kind text;
  notification_title text;
  notification_message text;
  notification_href text;
begin
  if tg_op = 'DELETE' then
    payload := to_jsonb(old);
  else
    payload := to_jsonb(new);
  end if;

  if tg_op = 'UPDATE' then
    previous_payload := to_jsonb(old);
    if (previous_payload - array['updated_at', 'reminder_claimed_at', 'reminder_sent_at'])
      = (payload - array['updated_at', 'reminder_claimed_at', 'reminder_sent_at']) then
      return new;
    end if;
  end if;

  if tg_table_name = 'cms_workspace_notices' then
    if tg_op <> 'DELETE' and payload ->> 'status' <> 'Published' then
      return new;
    end if;
    if jsonb_typeof(payload -> 'audience_roles') = 'array' then
      select coalesce(array_agg(value), array[]::text[])
        into roles
        from jsonb_array_elements_text(payload -> 'audience_roles') as audience(value);
    else
      roles := array['CEO', 'INVESTOR', 'PARTNER', 'CONTENT EDITOR', 'FINANCE', 'SECRETARY', 'DESIGNER'];
    end if;
    source_label := 'notice';
    notification_href := '/notifications';
  elsif tg_table_name = 'cms_business_goals' then
    roles := array['CEO', 'FINANCE', 'SECRETARY'];
    source_label := 'business goal';
    notification_href := '/analytics/goals';
  elsif tg_table_name = 'cms_timetable_events' then
    roles := case
      when coalesce((payload ->> 'is_pinned')::boolean, false)
        then array['CEO', 'INVESTOR', 'PARTNER', 'CONTENT EDITOR', 'FINANCE', 'SECRETARY', 'DESIGNER']
      else array['CEO']
    end;
    source_label := 'timetable activity';
    notification_href := '/timetable';
  elsif tg_table_name = 'cms_projects' then
    roles := array['CEO', 'FINANCE', 'SECRETARY'];
    source_label := 'project';
    notification_href := '/analytics/projects';
  elsif tg_table_name = 'cms_invoices' then
    roles := array['CEO', 'FINANCE'];
    source_label := 'invoice';
    notification_href := '/analytics/invoices';
  elsif tg_table_name = 'cms_receipts' then
    roles := array['CEO', 'FINANCE', 'SECRETARY'];
    source_label := 'receipt';
    notification_href := '/analytics/receipts';
  elsif tg_table_name = 'cms_financial_transactions' then
    roles := array['CEO', 'FINANCE', 'SECRETARY'];
    source_label := 'financial transaction';
    notification_href := '/analytics/finance';
  elsif tg_table_name = 'cms_proposals' then
    roles := array['CEO', 'FINANCE', 'SECRETARY'];
    source_label := 'quotation';
    notification_href := '/website/proposals';
  elsif tg_table_name = 'quote_requests' then
    roles := array['CEO', 'FINANCE', 'PARTNER', 'SECRETARY', 'CONTENT EDITOR'];
    source_label := 'quote request';
    notification_href := '/website/inquiries';
  elsif tg_table_name = 'cms_website_services' then
    roles := array['CEO', 'CONTENT EDITOR'];
    source_label := 'website service';
    notification_href := '/website/services';
  else
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    event_kind := 'deleted';
  elsif tg_op = 'INSERT' then
    event_kind := 'created';
  elsif tg_table_name = 'cms_workspace_notices'
    and previous_payload ->> 'status' is distinct from 'Published' then
    event_kind := 'published';
  else
    event_kind := 'updated';
  end if;

  source_id := coalesce(
    payload ->> 'id',
    payload ->> 'quote_id',
    payload ->> 'transaction_ref',
    payload ->> 'invoice_number',
    payload ->> 'receipt_number'
  );
  if source_id is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  notification_title := coalesce(
    nullif(btrim(payload ->> 'title'), ''),
    nullif(btrim(payload ->> 'name'), ''),
    nullif(btrim(payload ->> 'project_code'), ''),
    nullif(btrim(payload ->> 'invoice_number'), ''),
    nullif(btrim(payload ->> 'receipt_number'), ''),
    nullif(btrim(payload ->> 'transaction_ref'), ''),
    nullif(btrim(payload ->> 'business_name'), ''),
    source_label
  );
  notification_title := initcap(event_kind) || ' ' || source_label || ': ' || notification_title;

  notification_message := coalesce(
    nullif(btrim(payload ->> 'message'), ''),
    nullif(btrim(payload ->> 'description'), ''),
    nullif(btrim(payload ->> 'summary'), ''),
    nullif(btrim(payload ->> 'status'), '')
  );
  if tg_table_name = 'cms_business_goals' then
    notification_message := concat(
      'Target: ', coalesce(payload ->> 'target', '-'),
      ' | Metric: ', coalesce(payload ->> 'metric', '-'),
      ' | Period: ', coalesce(payload ->> 'period_start', '-'),
      ' to ', coalesce(payload ->> 'period_end', '-')
    );
  end if;

  insert into public.cms_notifications (
    source_table,
    source_id,
    event_type,
    title,
    message,
    href,
    audience_roles
  ) values (
    tg_table_name,
    source_id,
    event_kind,
    notification_title,
    notification_message,
    notification_href,
    roles
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.capture_cms_notification() from public, anon, authenticated;

do $$
declare
  source_table text;
begin
  foreach source_table in array array[
    'cms_workspace_notices',
    'cms_business_goals',
    'cms_timetable_events',
    'cms_projects',
    'cms_invoices',
    'cms_receipts',
    'cms_financial_transactions',
    'cms_proposals',
    'quote_requests',
    'cms_website_services'
  ] loop
    if to_regclass(format('public.%I', source_table)) is not null then
      execute format('drop trigger if exists cms_capture_notification on public.%I', source_table);
      execute format(
        'create trigger cms_capture_notification after insert or update or delete on public.%I for each row execute function public.capture_cms_notification()',
        source_table
      );
    end if;
  end loop;
end;
$$;

do $$
begin
  if to_regclass('public.cms_workspace_notices') is not null then
    insert into public.cms_notifications (
      source_table, source_id, event_type, title, message, href, audience_roles, created_at
    )
    select
      'cms_workspace_notices',
      notices.id::text,
      'snapshot',
      'Published notice: ' || notices.title,
      notices.message,
      '/notifications',
      coalesce(notices.audience_roles, array['CEO', 'INVESTOR', 'PARTNER', 'CONTENT EDITOR', 'FINANCE', 'SECRETARY', 'DESIGNER']),
      coalesce(notices.published_at, notices.created_at, now())
    from public.cms_workspace_notices as notices
    where notices.status = 'Published'
      and not exists (
        select 1 from public.cms_notifications as saved
        where saved.source_table = 'cms_workspace_notices'
          and saved.source_id = notices.id::text
          and saved.event_type = 'snapshot'
      );
  end if;

  if to_regclass('public.cms_business_goals') is not null then
    insert into public.cms_notifications (
      source_table, source_id, event_type, title, message, href, audience_roles, created_at
    )
    select
      'cms_business_goals',
      goals.id::text,
      'snapshot',
      'Current business goal: ' || goals.name,
      concat(
        'Target: ', goals.target,
        ' | Metric: ', goals.metric,
        ' | Period: ', goals.period_start,
        ' to ', goals.period_end
      ),
      '/analytics/goals',
      array['CEO', 'FINANCE', 'SECRETARY'],
      goals.created_at
    from public.cms_business_goals as goals
    where not exists (
      select 1 from public.cms_notifications as saved
      where saved.source_table = 'cms_business_goals'
        and saved.source_id = goals.id::text
        and saved.event_type = 'snapshot'
    );
  end if;

  if to_regclass('public.cms_timetable_events') is not null then
    insert into public.cms_notifications (
      source_table, source_id, event_type, title, message, href, audience_roles, created_at
    )
    select
      'cms_timetable_events',
      events.id::text,
      'snapshot',
      'Scheduled timetable activity: ' || events.title,
      coalesce(events.description, events.activity_date::text),
      '/timetable',
      case
        when events.is_pinned
          then array['CEO', 'INVESTOR', 'PARTNER', 'CONTENT EDITOR', 'FINANCE', 'SECRETARY', 'DESIGNER']
        else array['CEO']
      end,
      events.created_at
    from public.cms_timetable_events as events
    where not exists (
      select 1 from public.cms_notifications as saved
      where saved.source_table = 'cms_timetable_events'
        and saved.source_id = events.id::text
        and saved.event_type = 'snapshot'
    );
  end if;
end;
$$;
