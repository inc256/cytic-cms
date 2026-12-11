-- Optional project links for quotations and invoices.
-- Run after the core CMS schema has created cms_projects, cms_proposals, and cms_invoices.
-- Safe to rerun.

do $$
begin
  if to_regclass('public.cms_projects') is null
    or to_regclass('public.cms_proposals') is null
    or to_regclass('public.cms_invoices') is null
    or to_regprocedure('public.has_cms_role(text[])') is null then
    raise exception
      'Install the core CMS schema and RBAC first; cms_projects, cms_proposals, cms_invoices, and has_cms_role(text[]) are required.';
  end if;
end;
$$;

alter table public.cms_proposals
  add column if not exists project_id uuid
    references public.cms_projects(id) on delete set null;

alter table public.cms_invoices
  add column if not exists project_id uuid
    references public.cms_projects(id) on delete set null;

create index if not exists cms_proposals_project_id_idx
  on public.cms_proposals(project_id);
create index if not exists cms_invoices_project_id_idx
  on public.cms_invoices(project_id);

grant select (project_id) on public.cms_proposals to authenticated;
grant insert (project_id) on public.cms_proposals to authenticated;
grant update (project_id) on public.cms_proposals to authenticated;
grant select (project_id) on public.cms_invoices to authenticated;
grant insert (project_id) on public.cms_invoices to authenticated;
grant update (project_id) on public.cms_invoices to authenticated;

create or replace function public.set_cms_project_documents(
  project_uuid uuid,
  quotation_uuids uuid[] default '{}'::uuid[],
  invoice_uuids uuid[] default '{}'::uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  quotation_count bigint;
  invoice_count bigint;
begin
  if not public.has_cms_role(array['CEO']) then
    raise exception 'Only CEO can link documents to projects'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.cms_projects where id = project_uuid
  ) then
    raise exception 'Project not found'
      using errcode = 'P0002';
  end if;

  select count(*) into quotation_count
  from public.cms_proposals
  where id = any(coalesce(quotation_uuids, '{}'::uuid[]));
  if quotation_count <> cardinality(coalesce(quotation_uuids, '{}'::uuid[])) then
    raise exception 'One or more quotations were not found'
      using errcode = '22023';
  end if;

  select count(*) into invoice_count
  from public.cms_invoices
  where id = any(coalesce(invoice_uuids, '{}'::uuid[]));
  if invoice_count <> cardinality(coalesce(invoice_uuids, '{}'::uuid[])) then
    raise exception 'One or more invoices were not found'
      using errcode = '22023';
  end if;

  update public.cms_proposals
  set project_id = null
  where project_id = project_uuid
    and not (id = any(coalesce(quotation_uuids, '{}'::uuid[])));
  update public.cms_proposals
  set project_id = project_uuid
  where id = any(coalesce(quotation_uuids, '{}'::uuid[]));

  update public.cms_invoices
  set project_id = null
  where project_id = project_uuid
    and not (id = any(coalesce(invoice_uuids, '{}'::uuid[])));
  update public.cms_invoices
  set project_id = project_uuid
  where id = any(coalesce(invoice_uuids, '{}'::uuid[]));
end;
$$;

revoke all on function public.set_cms_project_documents(uuid, uuid[], uuid[])
  from public, anon, authenticated;
grant execute on function public.set_cms_project_documents(uuid, uuid[], uuid[])
  to authenticated;
