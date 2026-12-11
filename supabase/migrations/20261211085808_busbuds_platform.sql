create schema busbuds_private;
revoke all on schema busbuds_private from public, anon, authenticated;
grant usage on schema busbuds_private to authenticated, service_role;
alter default privileges in schema busbuds_private revoke execute on functions from public;

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create function busbuds_private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select (select auth.uid()) is not null and exists
  (select 1 from public.admin_users where user_id = (select auth.uid())) $$;
revoke all on function busbuds_private.is_admin() from public, anon;
grant execute on function busbuds_private.is_admin() to authenticated;

create function public.busbuds_is_admin() returns boolean
language sql stable set search_path = ''
as $$ select busbuds_private.is_admin() $$;

create table public.busbuds_seasons (
  year integer primary key check (year between 2020 and 2200),
  minor text not null default 'open' check (minor in ('open', 'full')),
  adult text not null default 'open' check (adult in ('open', 'full')),
  minor_capacity integer check (minor_capacity >= 0),
  adult_capacity integer check (adult_capacity >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.busbuds_versions (
  id uuid primary key default gen_random_uuid(),
  season_year integer not null references public.busbuds_seasons(year),
  config jsonb not null check (jsonb_typeof(config) = 'object' and octet_length(config::text) < 400000),
  revision integer not null default 1,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, season_year)
);
create index busbuds_versions_season on public.busbuds_versions (season_year, created_at desc);

create table public.busbuds_site (
  id boolean primary key default true check (id),
  live_version uuid references public.busbuds_versions(id),
  accepting boolean not null default false,
  session_hours integer not null default 24 check (session_hours between 1 and 168),
  retention_days integer not null default 365 check (retention_days between 7 and 3650),
  updated_at timestamptz not null default now()
);
insert into public.busbuds_site default values;

create table public.busbuds_groups (
  id uuid primary key default gen_random_uuid(),
  season_year integer not null references public.busbuds_seasons(year),
  name text not null check (length(name) between 1 and 120),
  normalized text not null,
  notes text not null default '' check (length(notes) <= 12000),
  merged_into uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, season_year),
  unique (season_year, normalized),
  foreign key (merged_into, season_year) references public.busbuds_groups(id, season_year),
  check (merged_into is distinct from id)
);
create index busbuds_groups_merged on public.busbuds_groups(merged_into);

create table public.busbuds_applications (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique,
  reference text not null unique default ('BB-' || upper(replace(gen_random_uuid()::text, '-', ''))),
  season_year integer not null,
  version_id uuid not null,
  full_name text not null check (length(full_name) between 1 and 180),
  email text not null check (length(email) between 3 and 254),
  phone text check (length(phone) <= 40),
  age smallint not null check (age between 0 and 120),
  category text generated always as (case when age < 18 then 'minor' else 'adult' end) stored,
  availability text not null check (availability in ('open', 'full')),
  outcome text generated always as ((case when age < 18 then 'minor' else 'adult' end) || '_' || availability) stored,
  is_group boolean not null,
  original_group_name text check (length(original_group_name) between 1 and 120),
  group_id uuid,
  experienced boolean,
  status text not null default 'new' check (status in ('new','review','waitlisted','accepted','rejected','withdrawn','archived')),
  language text not null check (language in ('da', 'en')),
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  privacy_ack_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (version_id, season_year) references public.busbuds_versions(id, season_year),
  foreign key (group_id, season_year) references public.busbuds_groups(id, season_year)
);
create index busbuds_apps_date on public.busbuds_applications (season_year, created_at desc, id);
create index busbuds_apps_retention on public.busbuds_applications (created_at);
create index busbuds_apps_email on public.busbuds_applications (season_year, email);
create index busbuds_apps_age on public.busbuds_applications (season_year, age);
create index busbuds_apps_filter on public.busbuds_applications (season_year, status, category, created_at desc);
create index busbuds_apps_group on public.busbuds_applications (group_id, created_at);
create index busbuds_apps_version on public.busbuds_applications (version_id);
create index busbuds_apps_answers on public.busbuds_applications using gin (answers jsonb_path_ops);

create table public.busbuds_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.busbuds_applications(id) on delete cascade,
  author uuid default auth.uid() references auth.users(id) on delete set null,
  body text not null check (length(btrim(body)) between 1 and 6000),
  created_at timestamptz not null default now()
);
create index busbuds_notes_application on public.busbuds_notes (application_id, created_at desc);

create table public.busbuds_status_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.busbuds_applications(id) on delete cascade,
  actor uuid references auth.users(id) on delete set null,
  old_status text,
  new_status text not null,
  created_at timestamptz not null default now()
);
create index busbuds_history_application on public.busbuds_status_history (application_id, created_at desc);

create table public.busbuds_audit (
  id uuid primary key default gen_random_uuid(),
  actor uuid references auth.users(id) on delete set null,
  action text not null,
  created_at timestamptz not null default now()
);

create table busbuds_private.sessions (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  id uuid not null unique default gen_random_uuid(),
  version_id uuid not null references public.busbuds_versions(id),
  expires_at timestamptz not null
);
create index busbuds_sessions_expiry on busbuds_private.sessions (expires_at);
create table busbuds_private.rate_limits (
  identifier text not null,
  bucket timestamptz not null,
  count integer not null,
  primary key (identifier, bucket)
);
create index busbuds_rate_expiry on busbuds_private.rate_limits (bucket);
alter table busbuds_private.sessions enable row level security;
alter table busbuds_private.rate_limits enable row level security;

do $$
declare tab text;
begin
  foreach tab in array array['admin_users','busbuds_seasons','busbuds_versions','busbuds_site','busbuds_groups','busbuds_applications','busbuds_notes','busbuds_status_history','busbuds_audit'] loop
    execute format('alter table public.%I enable row level security', tab);
    execute format('revoke all on public.%I from public, anon, authenticated', tab);
    if tab <> 'admin_users' then
      execute format('grant select on public.%I to authenticated', tab);
      execute format('create policy admin_read on public.%I for select to authenticated using ((select busbuds_private.is_admin()))', tab);
    end if;
  end loop;
end $$;

grant select on public.busbuds_versions to service_role;
grant insert (season_year, config) on public.busbuds_versions to authenticated;
grant update (config) on public.busbuds_versions to authenticated;
create policy drafts_insert on public.busbuds_versions for insert to authenticated
  with check ((select busbuds_private.is_admin()) and published_at is null);
create policy drafts_update on public.busbuds_versions for update to authenticated
  using ((select busbuds_private.is_admin()) and published_at is null)
  with check ((select busbuds_private.is_admin()) and published_at is null);

grant insert (year) on public.busbuds_seasons to authenticated;
create policy seasons_insert on public.busbuds_seasons for insert to authenticated with check ((select busbuds_private.is_admin()));
grant update (minor, adult) on public.busbuds_seasons to authenticated;
grant update (accepting, session_hours, retention_days) on public.busbuds_site to authenticated;
grant update (status) on public.busbuds_applications to authenticated;
grant update (notes) on public.busbuds_groups to authenticated;
grant insert (application_id, body) on public.busbuds_notes to authenticated;
create policy notes_insert on public.busbuds_notes for insert to authenticated with check ((select busbuds_private.is_admin()));
do $$
declare tab text;
begin
  foreach tab in array array['busbuds_seasons','busbuds_site','busbuds_applications','busbuds_groups'] loop
    execute format('create policy admin_update on public.%I for update to authenticated using ((select busbuds_private.is_admin())) with check ((select busbuds_private.is_admin()))', tab);
  end loop;
end $$;

create function busbuds_private.audit_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'busbuds_applications' and tg_op <> 'DELETE' then
    if tg_op = 'INSERT' or new.status is distinct from old.status then
      insert into public.busbuds_status_history(application_id, actor, old_status, new_status)
      values (new.id, auth.uid(), case when tg_op = 'UPDATE' then old.status end, new.status);
    elsif new.group_id is not distinct from old.group_id then
      return null;
    end if;
  end if;
  if auth.uid() is not null then
    insert into public.busbuds_audit(actor, action) values (auth.uid(), tg_table_name || '.' || lower(tg_op));
  end if;
  return null;
end $$;
create function busbuds_private.touch() returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_table_name = 'busbuds_versions' then
    if old.published_at is not null then raise insufficient_privilege using message = 'Published snapshots are immutable'; end if;
    new.revision := old.revision + 1;
  end if;
  return new;
end $$;
do $$
declare tab text;
begin
  foreach tab in array array['busbuds_site','busbuds_versions','busbuds_seasons','busbuds_groups','busbuds_applications'] loop
    execute format('create trigger touch before update on public.%I for each row execute function busbuds_private.touch()', tab);
  end loop;
  foreach tab in array array['busbuds_site','busbuds_versions','busbuds_seasons','busbuds_groups','busbuds_applications','busbuds_notes'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function busbuds_private.audit_change()', tab);
  end loop;
end $$;

create function busbuds_private.publish(id_to_publish uuid, expected_revision integer, go_live boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare draft public.busbuds_versions;
begin
  if not busbuds_private.is_admin() then raise insufficient_privilege; end if;
  select * into draft from public.busbuds_versions where id = id_to_publish for update;
  if not found or draft.revision <> expected_revision then
    raise exception 'Versionen er ændret. Genindlæs og prøv igen.';
  end if;
  if draft.published_at is null then
    if not exists (
      select 1 from jsonb_array_elements((draft.config->'steps') || (draft.config->'contact')) as step
      where step->>'role' = 'age' and step->>'type' = 'age' and step->>'required' = 'true'
    ) then raise exception 'Der mangler et obligatorisk aldersfelt.'; end if;
    update public.busbuds_versions set published_at = now() where id = id_to_publish;
  end if;
  if go_live then update public.busbuds_site set live_version = id_to_publish where id; end if;
end $$;

create function public.busbuds_publish(version_id uuid, expected_revision integer, go_live boolean)
returns void language sql set search_path = ''
as $$ select busbuds_private.publish(version_id, expected_revision, go_live) $$;

create function busbuds_private.rate_limit(identifier_hash text, endpoint text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare hits integer;
begin
  insert into busbuds_private.rate_limits as l(identifier, bucket, count)
  values (endpoint || ':' || identifier_hash, date_bin(interval '10 minutes', now(), timestamptz '2000-01-01'), 1)
  on conflict (identifier, bucket) do update set count = least(l.count + 1, 1000)
  returning count into hits;
  return hits <= case when endpoint = 'start' then 120 else 30 end;
end $$;

create function public.busbuds_limit(identifier_hash text, endpoint text)
returns boolean language sql set search_path = ''
as $$ select busbuds_private.rate_limit(identifier_hash, endpoint) $$;

create function busbuds_private.session_start(hash text, resume boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare site public.busbuds_site;
declare v public.busbuds_versions;
declare existing busbuds_private.sessions;
declare receipt jsonb;
begin
  select * into existing from busbuds_private.sessions where token_hash = hash and expires_at > now();
  if found then
    select jsonb_build_object('reference', reference, 'outcome', outcome) into receipt
      from public.busbuds_applications where session_id = existing.id;
    select * into v from public.busbuds_versions where id = existing.version_id;
    if receipt is not null then
      return jsonb_build_object('config', v.config, 'year', v.season_year, 'receipt', receipt);
    end if;
  end if;
  if resume and existing.id is null then return jsonb_build_object('stale', true); end if;
  select * into site from public.busbuds_site where id for share;
  if not site.accepting or site.live_version is null then
    return jsonb_build_object('closed', true, 'config', (select config from public.busbuds_versions where id = site.live_version and published_at is not null));
  end if;
  if existing.id is not null then
    return jsonb_build_object('config', v.config, 'year', v.season_year);
  end if;
  select * into v from public.busbuds_versions where id = site.live_version and published_at is not null;
  if not found then return jsonb_build_object('closed', true); end if;
  insert into busbuds_private.sessions(token_hash, version_id, expires_at)
  values (hash, v.id, now() + make_interval(hours => site.session_hours))
  on conflict (token_hash) do nothing;
  return jsonb_build_object('config', v.config, 'year', v.season_year);
end $$;

create function public.busbuds_start(hash text, resume boolean default false)
returns jsonb language sql set search_path = ''
as $$ select busbuds_private.session_start(hash, resume) $$;

create function busbuds_private.session_get(hash text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('config', v.config, 'reference', a.reference, 'outcome', a.outcome)
  from busbuds_private.sessions s join public.busbuds_versions v on v.id = s.version_id
  left join public.busbuds_applications a on a.session_id = s.id
  where s.token_hash = hash and s.expires_at > now()
$$;

create function public.busbuds_session(hash text)
returns jsonb language sql stable set search_path = ''
as $$ select busbuds_private.session_get(hash) $$;

create function busbuds_private.save_application(hash text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare session busbuds_private.sessions;
declare site public.busbuds_site;
declare season public.busbuds_seasons;
declare existing public.busbuds_applications;
declare age_value smallint := (payload->>'age')::smallint;
declare group_name text := nullif(trim(payload->>'group'), '');
declare group_uuid uuid;
begin
  select * into session from busbuds_private.sessions where token_hash = hash and expires_at > now() for update;
  if not found then return jsonb_build_object('code', 'expired'); end if;
  select * into existing from public.busbuds_applications where session_id = session.id;
  if found then return jsonb_build_object('reference', existing.reference, 'outcome', existing.outcome); end if;

  select * into site from public.busbuds_site where id for share;
  if not site.accepting then return jsonb_build_object('code', 'closed'); end if;
  select s.* into season from public.busbuds_seasons s join public.busbuds_versions v on v.season_year = s.year
    where v.id = session.version_id and v.published_at is not null for share of s;
  if not found then return jsonb_build_object('code', 'expired'); end if;

  if (payload->>'isGroup')::boolean and group_name is not null then
    -- Serializes same-season group creation with administrator merges.
    perform pg_advisory_xact_lock(123176921, season.year);
    insert into public.busbuds_groups(season_year, name, normalized)
      values (season.year, group_name, lower(regexp_replace(group_name, '[[:space:]]+', ' ', 'g')))
      on conflict (season_year, normalized) do nothing;
    select coalesce(merged_into, id) into group_uuid from public.busbuds_groups
      where season_year = season.year and normalized = lower(regexp_replace(group_name, '[[:space:]]+', ' ', 'g'));
  end if;
  insert into public.busbuds_applications (
    session_id, version_id, season_year, full_name, email, phone, age, availability,
    is_group, original_group_name, group_id, experienced, language, answers
  ) values (
    session.id, session.version_id, season.year, payload->>'name', lower(payload->>'email'), payload->>'phone', age_value,
    case when age_value < 18 then season.minor else season.adult end,
    coalesce((payload->>'isGroup')::boolean, false), case when group_uuid is not null then group_name end, group_uuid,
    (payload->>'experience')::boolean, payload->>'language', payload->'answers'
  ) returning * into existing;

  return jsonb_build_object('reference', existing.reference, 'outcome', existing.outcome);
end $$;

create function public.busbuds_submit(hash text, payload jsonb)
returns jsonb language sql set search_path = ''
as $$ select busbuds_private.save_application(hash, payload) $$;

create function busbuds_private.merge_groups(source_id uuid, target_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare year_value integer;
begin
  if not busbuds_private.is_admin() then raise insufficient_privilege; end if;
  select season_year into year_value from public.busbuds_groups where id = target_id;
  if year_value is null or source_id = target_id then raise exception 'Vælg to grupper fra samme år.'; end if;
  perform pg_advisory_xact_lock(123176921, year_value);
  if (select count(*) from public.busbuds_groups where id in (source_id, target_id) and season_year = year_value and merged_into is null) <> 2
    then raise exception 'Vælg to aktive grupper fra samme år.'; end if;
  update public.busbuds_groups target set notes = left(concat_ws(E'\n\n', nullif(target.notes, ''), nullif(source.notes, '')), 12000)
    from public.busbuds_groups source where target.id = target_id and source.id = source_id and source.notes <> '';
  update public.busbuds_applications set group_id = target_id where group_id = source_id;
  update public.busbuds_groups set merged_into = target_id where id = source_id or merged_into = source_id;
end $$;

create function public.busbuds_merge_groups(source_id uuid, target_id uuid)
returns void language sql set search_path = ''
as $$ select busbuds_private.merge_groups(source_id, target_id) $$;

create function busbuds_private.delete_application(application_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare session_uuid uuid;
declare group_uuid uuid;
declare year_value integer;
begin
  if not busbuds_private.is_admin() then raise insufficient_privilege; end if;
  select session_id, group_id, season_year into session_uuid, group_uuid, year_value from public.busbuds_applications a where a.id = application_id;
  if not found then return; end if;
  delete from busbuds_private.sessions where id = session_uuid;
  perform pg_advisory_xact_lock(123176921, year_value);
  delete from public.busbuds_applications a where a.id = application_id;
  if group_uuid is not null and not exists(select 1 from public.busbuds_applications where group_id = group_uuid) then
    delete from public.busbuds_groups where merged_into = group_uuid;
    delete from public.busbuds_groups where id = group_uuid;
  end if;
end $$;

create function public.busbuds_delete_application(application_id uuid)
returns void language sql set search_path = ''
as $$ select busbuds_private.delete_application(application_id) $$;

create function busbuds_private.maintenance()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare removed bigint;
declare retention integer;
declare group_year integer;
begin
  if auth.uid() is not null and not busbuds_private.is_admin() then raise insufficient_privilege; end if;
  select retention_days into retention from public.busbuds_site where id;
  delete from busbuds_private.rate_limits where bucket < now() - interval '1 day';
  delete from busbuds_private.sessions where expires_at <= now();
  for group_year in select year from public.busbuds_seasons order by year loop
    perform pg_advisory_xact_lock(123176921, group_year);
  end loop;
  delete from public.busbuds_applications where created_at < now() - make_interval(days => retention);
  get diagnostics removed = row_count;
  delete from public.busbuds_groups g where g.merged_into is not null and not exists
    (select 1 from public.busbuds_applications a where a.group_id = g.merged_into);
  delete from public.busbuds_groups g where g.merged_into is null and not exists
    (select 1 from public.busbuds_applications a where a.group_id = g.id);
  delete from public.busbuds_audit where created_at < now() - make_interval(days => retention);
  return removed;
end $$;

create function public.busbuds_purge_expired()
returns bigint language plpgsql set search_path = ''
as $$
begin
  if not busbuds_private.is_admin() then raise insufficient_privilege; end if;
  return busbuds_private.maintenance();
end $$;

revoke all on all functions in schema busbuds_private from public, anon, authenticated, service_role;
grant execute on function busbuds_private.is_admin(), busbuds_private.publish(uuid, integer, boolean),
  busbuds_private.merge_groups(uuid, uuid), busbuds_private.delete_application(uuid),
  busbuds_private.maintenance() to authenticated;
grant execute on function busbuds_private.session_start(text, boolean), busbuds_private.session_get(text),
  busbuds_private.save_application(text, jsonb), busbuds_private.rate_limit(text, text) to service_role;

do $$
declare fn record;
begin
  for fn in select oid::regprocedure as signature from pg_proc where pronamespace = 'public'::regnamespace and proname like 'busbuds\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn.signature);
  end loop;
end $$;

grant execute on function public.busbuds_is_admin(), public.busbuds_publish(uuid, integer, boolean),
  public.busbuds_merge_groups(uuid, uuid), public.busbuds_delete_application(uuid),
  public.busbuds_purge_expired() to authenticated;
grant execute on function public.busbuds_start(text, boolean), public.busbuds_session(text),
  public.busbuds_submit(text, jsonb), public.busbuds_limit(text, text) to service_role;
