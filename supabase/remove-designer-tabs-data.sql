-- Remove saved records for retired Designer Workspace document tabs.
-- Keep shared finance, website, and notice data; notices are a Notifications source.
begin;

do $$
begin
  if to_regclass('public.cms_workspace_documents') is null
    or to_regclass('public.cms_workspace_categories') is null
    or to_regclass('public.cms_workspace_acknowledgements') is null then
    raise exception 'Designer Workspace tables are missing; no data was removed.';
  end if;
end;
$$;

delete from public.cms_workspace_acknowledgements as acknowledgements
using public.cms_workspace_documents as documents
where acknowledgements.document_id = documents.id
  and documents.workspace_type in ('guideline', 'procedure', 'checklist', 'learning');

delete from public.cms_workspace_documents
where workspace_type in ('guideline', 'procedure', 'checklist', 'learning');

delete from public.cms_workspace_categories
where workspace_type in ('guideline', 'procedure', 'checklist', 'learning');

commit;
