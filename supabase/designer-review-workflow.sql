-- Install after the Designer Workspace tables, bucket, and CMS role helper.
-- Adds a compatibility title alias for legacy resource triggers and the
-- Designer Workspace design review workflow.
begin;

do $$
begin
  if to_regclass('public.cms_workspace_resources') is null then
    raise exception 'Install the Designer Workspace tables before this migration.';
  end if;
  if to_regprocedure('public.has_cms_role(text[])') is null then
    raise exception 'Install the CMS role helper before this migration.';
  end if;
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'cms_workspace_resources'
      and column_name = 'name'
  ) then
    raise exception 'cms_workspace_resources must have a name column.';
  end if;
end;
$$;

-- This trigger is shared by workspace tables with different column sets.
-- Compare row JSON so absent fields never raise "record NEW has no field".
create or replace function public.touch_cms_workspace_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
    and (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
    new := jsonb_populate_record(new, jsonb_build_object('updated_at', now()));
  end if;
  return new;
end;
$$;

alter table public.cms_workspace_resources
  add column if not exists title text;

update public.cms_workspace_resources
set title = name
where title is distinct from name;

create or replace function public.sync_cms_workspace_resource_title()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.title := new.name;
  return new;
end;
$$;

-- BEFORE triggers run alphabetically; populate the alias before legacy triggers read it.
drop trigger if exists a_cms_sync_workspace_resource_title
  on public.cms_workspace_resources;
create trigger a_cms_sync_workspace_resource_title
  before insert or update on public.cms_workspace_resources
  for each row execute function public.sync_cms_workspace_resource_title();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'designer-workspace',
  'designer-workspace',
  false,
  20971520,
  null
)
on conflict (id) do update
set public = false,
    file_size_limit = 20971520,
    allowed_mime_types = null;

create table if not exists public.cms_design_reviews (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  brief text not null default '',
  status text not null default 'Draft'
    check (status in ('Draft', 'In review', 'Changes requested', 'Approved')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cms_design_review_revisions (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.cms_design_reviews(id) on delete cascade,
  revision_number integer not null check (revision_number > 0),
  note text not null default '',
  file_path text,
  external_url text,
  submitted_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (review_id, revision_number),
  check (file_path is not null or external_url is not null),
  check (external_url is null or external_url ~* '^https?://')
);

create table if not exists public.cms_design_review_comments (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.cms_design_reviews(id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 5000),
  author_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists cms_design_reviews_created_by_updated_at_idx
  on public.cms_design_reviews (created_by, updated_at desc);
create index if not exists cms_design_review_revisions_review_id_idx
  on public.cms_design_review_revisions (review_id, revision_number desc);
create index if not exists cms_design_review_comments_review_id_idx
  on public.cms_design_review_comments (review_id, created_at);

alter table public.cms_design_reviews enable row level security;
alter table public.cms_design_review_revisions enable row level security;
alter table public.cms_design_review_comments enable row level security;

revoke all on public.cms_design_reviews from anon, authenticated;
revoke all on public.cms_design_review_revisions from anon, authenticated;
revoke all on public.cms_design_review_comments from anon, authenticated;
grant select on public.cms_design_reviews to authenticated;
grant select on public.cms_design_review_revisions to authenticated;
grant select, insert on public.cms_design_review_comments to authenticated;

drop policy if exists "Design reviews visible to submitters and reviewers"
  on public.cms_design_reviews;
create policy "Design reviews visible to submitters and reviewers"
  on public.cms_design_reviews for select to authenticated
  using (
    (
      created_by = (select auth.uid())
      and (select public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']))
    )
    or (select public.has_cms_role(array['CEO', 'CONTENT EDITOR']))
  );

drop policy if exists "Eligible users can create design reviews"
  on public.cms_design_reviews;
create policy "Eligible users can create design reviews"
  on public.cms_design_reviews for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and status = 'Draft'
    and (select public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']))
  );

drop policy if exists "Submitters and reviewers can update design reviews"
  on public.cms_design_reviews;
create policy "Submitters and reviewers can update design reviews"
  on public.cms_design_reviews for update to authenticated
  using (
    created_by = (select auth.uid())
    and status in ('Draft', 'Changes requested')
    and (select public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']))
    or (select public.has_cms_role(array['CEO', 'CONTENT EDITOR']))
  )
  with check (
    (
      created_by = (select auth.uid())
      and status in ('Draft', 'Changes requested', 'In review')
      and (select public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']))
    )
    or (select public.has_cms_role(array['CEO', 'CONTENT EDITOR']))
  );

drop policy if exists "Submitters and reviewers can read design revisions"
  on public.cms_design_review_revisions;
create policy "Submitters and reviewers can read design revisions"
  on public.cms_design_review_revisions for select to authenticated
  using (
    exists (
      select 1
      from public.cms_design_reviews as review
      where review.id = review_id
        and (
          (
            review.created_by = (select auth.uid())
            and (select public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']))
          )
          or (select public.has_cms_role(array['CEO', 'CONTENT EDITOR']))
        )
    )
  );

drop policy if exists "Submitters can add design revisions"
  on public.cms_design_review_revisions;
create policy "Submitters can add design revisions"
  on public.cms_design_review_revisions for insert to authenticated
  with check (
    submitted_by = (select auth.uid())
    and exists (
      select 1
      from public.cms_design_reviews as review
      where review.id = review_id
        and review.created_by = (select auth.uid())
        and review.status in ('Draft', 'Changes requested')
        and (select public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']))
    )
  );

drop policy if exists "Submitters and reviewers can read design comments"
  on public.cms_design_review_comments;
create policy "Submitters and reviewers can read design comments"
  on public.cms_design_review_comments for select to authenticated
  using (
    exists (
      select 1
      from public.cms_design_reviews as review
      where review.id = review_id
        and (
          (
            review.created_by = (select auth.uid())
            and (select public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']))
          )
          or (select public.has_cms_role(array['CEO', 'CONTENT EDITOR']))
        )
    )
  );

drop policy if exists "Submitters and reviewers can add design comments"
  on public.cms_design_review_comments;
create policy "Submitters and reviewers can add design comments"
  on public.cms_design_review_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1
      from public.cms_design_reviews as review
      where review.id = review_id
        and (
          (select public.has_cms_role(array['CEO', 'CONTENT EDITOR']))
          or (
            review.created_by = (select auth.uid())
            and review.status in ('In review', 'Changes requested')
            and (select public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']))
          )
        )
    )
  );

create or replace function public.create_workspace_design_review(
  p_title text,
  p_brief text,
  p_note text,
  p_file_path text,
  p_external_url text,
  p_submit_for_review boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  review_id uuid;
begin
  if auth.uid() is null
    or not public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']) then
    raise exception 'You are not allowed to submit design reviews.';
  end if;
  if nullif(btrim(p_title), '') is null then
    raise exception 'A design title is required.';
  end if;
  if nullif(btrim(p_file_path), '') is null
    and nullif(btrim(p_external_url), '') is null then
    raise exception 'Attach a file or provide an HTTP/HTTPS material link.';
  end if;
  if nullif(btrim(p_file_path), '') is not null
    and split_part(btrim(p_file_path), '/', 1) <> auth.uid()::text then
    raise exception 'Design attachments must be uploaded by the submitter.';
  end if;
  if p_external_url is not null and p_external_url !~* '^https?://' then
    raise exception 'Material links must use HTTP or HTTPS.';
  end if;

  insert into public.cms_design_reviews (title, brief, status)
  values (btrim(p_title), coalesce(btrim(p_brief), ''), 'Draft')
  returning id into review_id;

  insert into public.cms_design_review_revisions (
    review_id, revision_number, note, file_path, external_url
  ) values (
    review_id, 1, coalesce(btrim(p_note), ''), nullif(btrim(p_file_path), ''),
    nullif(btrim(p_external_url), '')
  );

  if p_submit_for_review then
    update public.cms_design_reviews
    set status = 'In review',
        submitted_at = now(),
        updated_at = now()
    where id = review_id;
  end if;

  return review_id;
end;
$$;

create or replace function public.submit_workspace_design_review_revision(
  p_review_id uuid,
  p_note text,
  p_file_path text,
  p_external_url text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  review_row public.cms_design_reviews%rowtype;
  next_revision integer;
begin
  select * into review_row
  from public.cms_design_reviews
  where id = p_review_id
  for update;
  if not found or review_row.created_by <> auth.uid() then
    raise exception 'Design review not found or access denied.';
  end if;
  if not public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']) then
    raise exception 'You are not allowed to submit design revisions.';
  end if;
  if review_row.status not in ('Draft', 'Changes requested') then
    raise exception 'A new revision can only be submitted for a draft or requested changes.';
  end if;
  if nullif(btrim(p_file_path), '') is null
    and nullif(btrim(p_external_url), '') is null then
    raise exception 'Attach a file or provide an HTTP/HTTPS material link.';
  end if;
  if nullif(btrim(p_file_path), '') is not null
    and split_part(btrim(p_file_path), '/', 1) <> auth.uid()::text then
    raise exception 'Design attachments must be uploaded by the submitter.';
  end if;
  if p_external_url is not null and p_external_url !~* '^https?://' then
    raise exception 'Material links must use HTTP or HTTPS.';
  end if;

  select coalesce(max(revision_number), 0) + 1
  into next_revision
  from public.cms_design_review_revisions
  where review_id = p_review_id;

  insert into public.cms_design_review_revisions (
    review_id, revision_number, note, file_path, external_url
  ) values (
    p_review_id, next_revision, coalesce(btrim(p_note), ''),
    nullif(btrim(p_file_path), ''), nullif(btrim(p_external_url), '')
  );

  update public.cms_design_reviews
  set status = 'In review',
      submitted_at = now(),
      reviewed_at = null,
      reviewed_by = null,
      approved_at = null,
      approved_by = null,
      updated_at = now()
  where id = p_review_id;

  return next_revision;
end;
$$;

create or replace function public.decide_workspace_design_review(
  p_review_id uuid,
  p_status text,
  p_comment text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
begin
  if not public.has_cms_role(array['CEO', 'CONTENT EDITOR']) then
    raise exception 'Only a CEO or Content Editor can review designs.';
  end if;
  if p_status not in ('Changes requested', 'Approved') then
    raise exception 'Choose Changes requested or Approved.';
  end if;
  if p_status = 'Changes requested' and nullif(btrim(p_comment), '') is null then
    raise exception 'Add feedback before requesting changes.';
  end if;

  select status into current_status
  from public.cms_design_reviews
  where id = p_review_id
  for update;
  if not found or current_status <> 'In review' then
    raise exception 'Only designs in review can be approved or returned for changes.';
  end if;

  update public.cms_design_reviews
  set status = p_status,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      approved_by = case when p_status = 'Approved' then auth.uid() else null end,
      approved_at = case when p_status = 'Approved' then now() else null end,
      updated_at = now()
  where id = p_review_id;

  if nullif(btrim(p_comment), '') is not null then
    insert into public.cms_design_review_comments (review_id, body)
    values (p_review_id, btrim(p_comment));
  end if;
end;
$$;

revoke all on function public.create_workspace_design_review(
  text, text, text, text, text, boolean
) from public, anon;
create or replace function public.submit_workspace_design_review(p_review_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  review_row public.cms_design_reviews%rowtype;
begin
  select * into review_row
  from public.cms_design_reviews
  where id = p_review_id
  for update;
  if not found or review_row.created_by <> auth.uid() then
    raise exception 'Design review not found or access denied.';
  end if;
  if not public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']) then
    raise exception 'You are not allowed to submit designs.';
  end if;
  if review_row.status <> 'Draft' then
    raise exception 'Only a draft can be submitted for review.';
  end if;

  update public.cms_design_reviews
  set status = 'In review',
      submitted_at = now(),
      updated_at = now()
  where id = p_review_id;
end;
$$;

revoke all on function public.submit_workspace_design_review(uuid) from public, anon;
revoke all on function public.submit_workspace_design_review_revision(
  uuid, text, text, text
) from public, anon;
revoke all on function public.decide_workspace_design_review(
  uuid, text, text
) from public, anon;
grant execute on function public.create_workspace_design_review(
  text, text, text, text, text, boolean
) to authenticated;
grant execute on function public.submit_workspace_design_review(uuid) to authenticated;
grant execute on function public.submit_workspace_design_review_revision(
  uuid, text, text, text
) to authenticated;
grant execute on function public.decide_workspace_design_review(
  uuid, text, text
) to authenticated;

drop policy if exists "Design review members can upload files" on storage.objects;
create policy "Design review members can upload files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'designer-workspace'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']))
  );

drop policy if exists "Design review members can read submitted files" on storage.objects;
create policy "Design review members can read submitted files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'designer-workspace'
    and exists (
      select 1
      from public.cms_design_review_revisions as revision
      join public.cms_design_reviews as review on review.id = revision.review_id
      where revision.file_path = storage.objects.name
        and (
          (
            review.created_by = (select auth.uid())
            and (select public.has_cms_role(array['CEO', 'CONTENT EDITOR', 'DESIGNER']))
          )
          or (select public.has_cms_role(array['CEO', 'CONTENT EDITOR']))
        )
    )
  );

commit;
