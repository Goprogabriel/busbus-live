alter table public.busbuds_versions add column archived_at timestamptz;

-- Keep the most recently edited draft for each year. Retain every older snapshot.
with ranked_drafts as (
  select id, row_number() over (
    partition by season_year order by updated_at desc, created_at desc, id desc
  ) as position
  from public.busbuds_versions
  where published_at is null
)
update public.busbuds_versions as version
set archived_at = now()
from ranked_drafts
where version.id = ranked_drafts.id and ranked_drafts.position > 1;

create unique index busbuds_one_active_draft
on public.busbuds_versions (season_year)
where published_at is null and archived_at is null;

alter policy drafts_update on public.busbuds_versions
  using ((select busbuds_private.is_admin()) and published_at is null and archived_at is null)
  with check ((select busbuds_private.is_admin()) and published_at is null and archived_at is null);

create or replace function busbuds_private.touch() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_table_name = 'busbuds_versions' then
    if old.published_at is not null or old.archived_at is not null then
      raise insufficient_privilege using message = 'Published and archived snapshots are immutable';
    end if;
    new.revision := old.revision + 1;
  end if;
  return new;
end $$;

create function public.busbuds_create_draft(selected_year integer, draft_config jsonb, festival_start date default null)
returns table (id uuid, revision integer)
language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.busbuds_seasons (year) values (selected_year)
  on conflict (year) do nothing;

  if festival_start is not null then
    update public.busbuds_seasons
    set starts_on = festival_start
    where year = selected_year and starts_on is null;
  end if;

  return query
    insert into public.busbuds_versions as draft (season_year, config)
    values (selected_year, draft_config)
    on conflict (season_year) where published_at is null and archived_at is null do nothing
    returning draft.id, draft.revision;

  if not found then
    raise unique_violation using message = 'Der findes allerede en kladde for det år. Genindlæs siden for at åbne den.';
  end if;
end $$;

revoke all on function public.busbuds_create_draft(integer, jsonb, date) from public, anon, authenticated;
grant execute on function public.busbuds_create_draft(integer, jsonb, date) to authenticated;
