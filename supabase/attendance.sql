-- CEO-managed employee attendance.
-- Run after supabase/rbac.sql and supabase/user-management.sql.

do $$
begin
  if to_regclass('public.cms_user_roles') is null
    or to_regprocedure('public.has_cms_role(text[])') is null then
    raise exception 'Install supabase/rbac.sql first.';
  end if;
  if to_regclass('public.cms_team_profiles') is null then
    raise exception 'Install supabase/user-management.sql first.';
  end if;
end;
$$;

create table if not exists public.cms_attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  checked_in_by uuid not null references auth.users(id),
  checked_out_at timestamptz,
  checked_out_by uuid references auth.users(id),
  constraint cms_attendance_checkout_after_checkin
    check (checked_out_at is null or checked_out_at >= checked_in_at)
);

create unique index if not exists cms_attendance_one_open_session_per_user
  on public.cms_attendance_sessions (user_id)
  where checked_out_at is null;

create index if not exists cms_attendance_user_checkin_idx
  on public.cms_attendance_sessions (user_id, checked_in_at desc);

alter table public.cms_attendance_sessions enable row level security;
revoke all on public.cms_attendance_sessions from public, anon, authenticated;
grant select on public.cms_attendance_sessions to authenticated;

drop policy if exists "Users can read their own attendance"
  on public.cms_attendance_sessions;
create policy "Users can read their own attendance"
  on public.cms_attendance_sessions for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "CEO can read all attendance"
  on public.cms_attendance_sessions;
create policy "CEO can read all attendance"
  on public.cms_attendance_sessions for select to authenticated
  using (public.has_cms_role(array['CEO']));

create or replace function public.record_cms_attendance_check_in(target_user_id uuid)
returns public.cms_attendance_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  attendance_session public.cms_attendance_sessions;
begin
  if not public.has_cms_role(array['CEO']) then
    raise exception 'Only the CEO can record attendance.';
  end if;

  if not exists (
    select 1
    from public.cms_team_profiles as profiles
    where profiles.user_id = target_user_id
      and profiles.employment_status = 'Active'
  ) then
    raise exception 'Only active team members can be checked in.';
  end if;

  if exists (
    select 1
    from public.cms_attendance_sessions as sessions
    where sessions.user_id = target_user_id
      and sessions.checked_out_at is null
  ) then
    raise exception 'This team member is already checked in.';
  end if;

  insert into public.cms_attendance_sessions (user_id, checked_in_by)
  values (target_user_id, auth.uid())
  returning * into attendance_session;

  return attendance_session;
end;
$$;

create or replace function public.record_cms_attendance_check_out(target_session_id uuid)
returns public.cms_attendance_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  attendance_session public.cms_attendance_sessions;
begin
  if not public.has_cms_role(array['CEO']) then
    raise exception 'Only the CEO can record attendance.';
  end if;

  update public.cms_attendance_sessions
  set checked_out_at = now(),
      checked_out_by = auth.uid()
  where id = target_session_id
    and checked_out_at is null
  returning * into attendance_session;

  if not found then
    raise exception 'This attendance session is already checked out or does not exist.';
  end if;

  return attendance_session;
end;
$$;

revoke all on function public.record_cms_attendance_check_in(uuid) from public, anon, authenticated;
revoke all on function public.record_cms_attendance_check_out(uuid) from public, anon, authenticated;
grant execute on function public.record_cms_attendance_check_in(uuid) to authenticated;
grant execute on function public.record_cms_attendance_check_out(uuid) to authenticated;

create or replace function public.get_cms_office_presence()
returns table (
  id uuid,
  full_name text,
  job_title text,
  checked_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_cms_role(array['DESIGNER']) then
    raise exception 'Only DESIGNER accounts can view the office presence roster.';
  end if;

  return query
  select
    sessions.id,
    coalesce(nullif(btrim(profiles.full_name), ''), 'Unnamed team member'),
    nullif(btrim(profiles.job_title), ''),
    sessions.checked_in_at
  from public.cms_attendance_sessions as sessions
  left join public.cms_team_profiles as profiles on profiles.user_id = sessions.user_id
  where sessions.checked_out_at is null
  order by sessions.checked_in_at;
end;
$$;

revoke all on function public.get_cms_office_presence() from public, anon, authenticated;
grant execute on function public.get_cms_office_presence() to authenticated;
