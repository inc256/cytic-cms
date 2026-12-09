-- Run only after deploying the timetable-reminders Edge Function and storing
-- the two named values in Supabase Vault (see README.md).

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if to_regclass('vault.decrypted_secrets') is null then
    raise exception 'Enable Supabase Vault and add cms_timetable_project_url and cms_timetable_cron_secret first.';
  end if;
  if not exists (
    select 1 from vault.decrypted_secrets where name = 'cms_timetable_project_url'
  ) or not exists (
    select 1 from vault.decrypted_secrets where name = 'cms_timetable_cron_secret'
  ) then
    raise exception 'Add cms_timetable_project_url and cms_timetable_cron_secret to Supabase Vault first.';
  end if;
end;
$$;

create or replace function public.invoke_cms_timetable_reminders()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_url text;
  cron_secret text;
  request_id bigint;
begin
  select decrypted_secret into project_url
  from vault.decrypted_secrets
  where name = 'cms_timetable_project_url';
  select decrypted_secret into cron_secret
  from vault.decrypted_secrets
  where name = 'cms_timetable_cron_secret';

  if project_url is null or cron_secret is null then
    raise exception 'Timetable reminder scheduler secrets are missing.';
  end if;

  select net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/timetable-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-timetable-cron-secret', cron_secret
    ),
    body := '{}'::jsonb
  ) into request_id;

  return request_id;
end;
$$;

revoke all on function public.invoke_cms_timetable_reminders() from public, anon, authenticated;

select cron.unschedule(jobid)
from cron.job
where jobname = 'cms-timetable-reminders';

select cron.schedule(
  'cms-timetable-reminders',
  '* * * * *',
  'select public.invoke_cms_timetable_reminders();'
);
