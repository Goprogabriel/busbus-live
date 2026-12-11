alter table public.busbuds_seasons add column starts_on date
  constraint busbuds_season_start_in_year check (extract(year from starts_on) = year);
grant update (starts_on) on public.busbuds_seasons to authenticated;

alter table public.busbuds_applications add column birth_date date
  constraint busbuds_birth_date_before_submission check (birth_date <= (created_at at time zone 'Europe/Copenhagen')::date);

-- 2027's first official festival day. Administrators set the date for other years.
-- https://www.roskilde-festival.dk/presse/pressemateriale/fakta-om-roskilde-festival
update public.busbuds_seasons set starts_on = date '2027-06-26' where year = 2027 and starts_on is null;

create function busbuds_private.age_step(config jsonb)
returns jsonb language sql immutable set search_path = ''
as $$
  select step
  from jsonb_array_elements(coalesce(config->'steps', '[]') || coalesce(config->'contact', '[]')) as step
  where step->>'role' = 'age'
  limit 1
$$;

create function busbuds_private.upgrade_age_steps(steps jsonb)
returns jsonb language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_agg(
    case when step->>'role' = 'age' and step->>'type' = 'age'
      then (step - 'default') || jsonb_build_object(
        'type', 'birthdate',
        'title', jsonb_build_object('da', 'Hvornår er du født?', 'en', 'What is your date of birth?'),
        'help', jsonb_build_object('da', 'Vi beregner din alder på festivalens første dag.', 'en', 'We calculate your age on the first day of the festival.'),
        'placeholder', jsonb_build_object('da', '', 'en', ''), 'auto', false, 'filter', false
      )
      else step
    end order by position
  ), '[]')
  from jsonb_array_elements(steps) with ordinality as items(step, position)
$$;

create function busbuds_private.upgrade_age_config(config jsonb)
returns jsonb language sql immutable set search_path = ''
as $$
  select config || jsonb_build_object(
    'steps', busbuds_private.upgrade_age_steps(config->'steps'),
    'contact', busbuds_private.upgrade_age_steps(config->'contact')
  )
$$;

update public.busbuds_versions
set config = busbuds_private.upgrade_age_config(config)
where published_at is null and busbuds_private.age_step(config)->>'type' = 'age';

-- Keep historical published configurations and outstanding sessions intact.
with successor as (
  insert into public.busbuds_versions(season_year, config, published_at)
  select v.season_year, busbuds_private.upgrade_age_config(v.config), now()
  from public.busbuds_site site
  join public.busbuds_versions v on v.id = site.live_version
  join public.busbuds_seasons season on season.year = v.season_year
  where v.published_at is not null and season.starts_on is not null
    and busbuds_private.age_step(v.config)->>'type' = 'age'
  returning id
)
update public.busbuds_site site set live_version = successor.id from successor where site.id;

create function busbuds_private.age_on(birth_date date, reference_date date)
returns integer language sql immutable strict set search_path = ''
as $$
  select case when birth_date <= reference_date
    then extract(year from age(reference_date::timestamp, birth_date::timestamp))::integer
  end
$$;

revoke all on function busbuds_private.age_step(jsonb), busbuds_private.upgrade_age_steps(jsonb),
  busbuds_private.upgrade_age_config(jsonb), busbuds_private.age_on(date, date) from public, anon, authenticated;
grant execute on function busbuds_private.age_on(date, date) to authenticated;

create view public.busbuds_application_ages with (security_invoker = true) as
select a.*, s.starts_on as festival_starts_on,
  busbuds_private.age_on(a.birth_date, (now() at time zone 'Europe/Copenhagen')::date) as age_today,
  busbuds_private.age_on(a.birth_date, s.starts_on) as age_at_festival
from public.busbuds_applications a
join public.busbuds_seasons s on s.year = a.season_year;

revoke all on public.busbuds_application_ages from public, anon, authenticated;
grant select on public.busbuds_application_ages to authenticated;

create or replace function busbuds_private.publish(id_to_publish uuid, expected_revision integer, go_live boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare draft public.busbuds_versions;
begin
  if not busbuds_private.is_admin() then raise insufficient_privilege; end if;
  select * into draft from public.busbuds_versions where id = id_to_publish for update;
  if not found or draft.revision <> expected_revision then
    raise exception 'Versionen er ændret. Genindlæs og prøv igen.';
  end if;
  if not coalesce(busbuds_private.age_step(draft.config) @> '{"type":"birthdate","required":true,"conditions":[]}'::jsonb, false) then
    raise exception 'Formularen skal have et obligatorisk fødselsdatofelt. Kopiér ældre versioner til en kladde.';
  end if;
  if go_live then
    perform 1 from public.busbuds_site where id for update;
    if not exists (select 1 from public.busbuds_seasons where year = draft.season_year and starts_on is not null for share) then
      raise exception 'Sæt festivalens første dag under Indstillinger før udgivelse på forsiden.';
    end if;
  end if;
  if draft.published_at is null then
    update public.busbuds_versions set published_at = now() where id = id_to_publish;
  end if;
  if go_live then update public.busbuds_site set live_version = id_to_publish where id; end if;
end $$;

create or replace function busbuds_private.session_start(hash text, resume boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare site public.busbuds_site;
declare v public.busbuds_versions;
declare existing busbuds_private.sessions;
declare receipt jsonb;
declare festival_date date;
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
  if existing.id is null then
    select * into v from public.busbuds_versions where id = site.live_version and published_at is not null;
    if not found then return jsonb_build_object('closed', true); end if;
  end if;
  select starts_on into festival_date from public.busbuds_seasons where year = v.season_year;
  if festival_date is null and busbuds_private.age_step(v.config)->>'type' = 'birthdate' then
    return jsonb_build_object('closed', true, 'config', v.config);
  end if;
  if existing.id is null then
    insert into busbuds_private.sessions(token_hash, version_id, expires_at)
    values (hash, v.id, now() + make_interval(hours => site.session_hours))
    on conflict (token_hash) do nothing;
  end if;
  return jsonb_build_object('config', v.config, 'year', v.season_year, 'festivalDate', festival_date);
end $$;

create or replace function busbuds_private.session_get(hash text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('config', v.config, 'reference', a.reference, 'outcome', a.outcome, 'festivalDate', season.starts_on)
  from busbuds_private.sessions s join public.busbuds_versions v on v.id = s.version_id
  join public.busbuds_seasons season on season.year = v.season_year
  left join public.busbuds_applications a on a.session_id = s.id
  where s.token_hash = hash and s.expires_at > now()
$$;

create or replace function busbuds_private.save_application(hash text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare session busbuds_private.sessions;
declare site public.busbuds_site;
declare season public.busbuds_seasons;
declare existing public.busbuds_applications;
declare age_value integer;
declare age_question jsonb;
declare birth_text text;
declare birth_value date;
declare answer_values jsonb := payload->'answers';
declare today date := (now() at time zone 'Europe/Copenhagen')::date;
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

  select busbuds_private.age_step(v.config) into age_question from public.busbuds_versions v where v.id = session.version_id;
  if age_question->>'type' = 'birthdate' then
    if season.starts_on is null then return jsonb_build_object('code', 'closed'); end if;
    if payload->>'festivalDate' is distinct from season.starts_on::text then
      return jsonb_build_object('code', 'expired');
    end if;
    birth_text := answer_values->>(age_question->>'id');
    if birth_text is null or birth_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or not pg_input_is_valid(birth_text, 'date') then
      return jsonb_build_object('code', 'invalid');
    end if;
    birth_value := birth_text::date;
    age_value := busbuds_private.age_on(birth_value, season.starts_on);
    if birth_value > today or busbuds_private.age_on(birth_value, today) > 120 or age_value is null
      or age_value not between greatest(0, coalesce((age_question->>'min')::numeric, 0))
        and least(120, coalesce((age_question->>'max')::numeric, 120)) then
      return jsonb_build_object('code', 'invalid');
    end if;
    answer_values := answer_values - (age_question->>'id');
  else
    age_value := (payload->>'age')::integer;
    if age_value is null or age_value not between 0 and 120 then return jsonb_build_object('code', 'invalid'); end if;
  end if;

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
    session_id, version_id, season_year, full_name, email, phone, age, birth_date, availability,
    is_group, original_group_name, group_id, experienced, language, answers
  ) values (
    session.id, session.version_id, season.year, payload->>'name', lower(payload->>'email'), payload->>'phone', age_value, birth_value,
    case when age_value < 18 then season.minor else season.adult end,
    coalesce((payload->>'isGroup')::boolean, false), case when group_uuid is not null then group_name end, group_uuid,
    (payload->>'experience')::boolean, payload->>'language', answer_values
  ) returning * into existing;

  return jsonb_build_object('reference', existing.reference, 'outcome', existing.outcome);
end $$;

create or replace function public.busbuds_search(
  selected_year integer, filters jsonb default '{}', sort_by text default 'created_at',
  ascending boolean default false, page_size integer default 30, page_offset integer default 0
)
returns jsonb language sql stable set search_path = ''
as $$
with matched as materialized (
  select a.*
  from public.busbuds_application_ages a
  where a.season_year = selected_year
    and (nullif(filters->>'query', '') is null or strpos(lower(concat_ws(' ', a.full_name, a.email, a.phone, a.reference, a.original_group_name)), lower(filters->>'query')) > 0)
    and (nullif(filters->>'status', '') is null or a.status = filters->>'status')
    and (nullif(filters->>'category', '') is null or a.category = filters->>'category')
    and (nullif(filters->>'adultToday', '') is null or (a.age_today >= 18) = (filters->>'adultToday')::boolean)
    and (nullif(filters->>'adultAtFestival', '') is null or (a.age_at_festival >= 18) = (filters->>'adultAtFestival')::boolean)
    and (nullif(filters->>'outcome', '') is null or a.outcome = filters->>'outcome')
    and (nullif(filters->>'group', '') is null or a.group_id = (filters->>'group')::uuid)
    and (nullif(filters->>'isGroup', '') is null or a.is_group = (filters->>'isGroup')::boolean)
    and (nullif(filters->>'experience', '') is null or a.experienced = (filters->>'experience')::boolean)
    and (nullif(filters->>'minAge', '') is null or a.age >= (filters->>'minAge')::numeric)
    and (nullif(filters->>'maxAge', '') is null or a.age <= (filters->>'maxAge')::numeric)
    and (nullif(filters->>'from', '') is null or a.created_at >= ((filters->>'from')::date::timestamp at time zone 'Europe/Copenhagen'))
    and (nullif(filters->>'to', '') is null or a.created_at < (((filters->>'to')::date + 1)::timestamp at time zone 'Europe/Copenhagen'))
    and not exists (
      select 1 from jsonb_array_elements(coalesce(filters->'dynamic', '[]')) as f
      where not coalesce(case f->>'op'
        when 'eq' then a.answers -> (f->>'id') = f->'value'
        when 'includes' then jsonb_typeof(a.answers -> (f->>'id')) = 'array'
          and (a.answers -> (f->>'id')) @> jsonb_build_array(f->'value')
        when 'contains' then strpos(lower(a.answers ->> (f->>'id')), lower(f->>'value')) > 0
        when 'gte' then case when jsonb_typeof(a.answers -> (f->>'id')) = 'number' then (a.answers ->> (f->>'id'))::numeric >= (f->>'value')::numeric else false end
        when 'lte' then case when jsonb_typeof(a.answers -> (f->>'id')) = 'number' then (a.answers ->> (f->>'id'))::numeric <= (f->>'value')::numeric else false end
        else false end, false)
    )
    and (filters->'ids' is null or filters->'ids' ? a.id::text)
), values_to_sort as (
  select m.*,
    case sort_by when 'full_name' then lower(m.full_name) when 'email' then m.email when 'phone' then m.phone
      when 'status' then m.status when 'category' then m.category when 'outcome' then m.outcome when 'original_group_name' then m.original_group_name
      when 'is_group' then m.is_group::text when 'experienced' then m.experienced::text
      else case when sort_by like 'answer:%' and jsonb_typeof(m.answers -> substr(sort_by, 8)) not in ('number', 'null')
        then lower(m.answers ->> substr(sort_by, 8)) end
    end as text_sort,
    case when sort_by = 'age' then m.age::numeric
      when sort_by = 'age_today' then m.age_today::numeric
      when sort_by = 'age_at_festival' then m.age_at_festival::numeric
      when sort_by like 'answer:%' and jsonb_typeof(m.answers -> substr(sort_by, 8)) = 'number'
        then (m.answers ->> substr(sort_by, 8))::numeric
    end as numeric_sort
  from matched m
), windowed as (
  select s.*,
    row_number() over(order by case when ascending then numeric_sort end asc nulls last,
      case when not ascending then numeric_sort end desc nulls last,
      case when ascending then text_sort end asc nulls last, case when not ascending then text_sort end desc nulls last,
      case when ascending then created_at end asc, created_at desc, id) as sort_position
  from values_to_sort s
  order by sort_position offset greatest(0, page_offset) limit least(250, greatest(1, page_size))
)
select jsonb_build_object(
  'total', (select count(*) from matched),
  'rows', coalesce((select jsonb_agg(to_jsonb(w) - array['numeric_sort', 'text_sort', 'sort_position', 'session_id'] order by sort_position) from windowed w), '[]'::jsonb)
)
$$;
