create function public.busbuds_search(
  selected_year integer, filters jsonb default '{}', sort_by text default 'created_at',
  ascending boolean default false, page_size integer default 30, page_offset integer default 0
)
returns jsonb language sql stable set search_path = ''
as $$
with matched as materialized (
  select a.*
  from public.busbuds_applications a
  where a.season_year = selected_year
    and (nullif(filters->>'query', '') is null or strpos(lower(concat_ws(' ', a.full_name, a.email, a.phone, a.reference, a.original_group_name)), lower(filters->>'query')) > 0)
    and (nullif(filters->>'status', '') is null or a.status = filters->>'status')
    and (nullif(filters->>'category', '') is null or a.category = filters->>'category')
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

create function public.busbuds_group_report(selected_year integer)
returns jsonb language sql stable set search_path = ''
as $$
with consecutive as (
  select a.group_id, a.age, a.experienced, a.created_at,
    a.created_at - lag(a.created_at) over (partition by a.group_id order by a.created_at) as gap
  from public.busbuds_applications a
  where a.season_year = selected_year and a.group_id is not null
), summaries as (
  select c.group_id, count(*) as count, count(*) filter (where c.age < 18) as minors,
    count(*) filter (where c.experienced) as experienced,
    count(*) filter (where c.experienced is null) as unknown_experience,
    round((extract(epoch from min(c.gap)) / 60)::numeric, 1) as fastest_minutes,
    count(*) filter (where c.gap <= interval '1 hour') as within_hour
  from consecutive c group by c.group_id
)
select coalesce(jsonb_agg(jsonb_build_object(
  'id', g.id, 'season_year', g.season_year, 'name', g.name, 'notes', g.notes, 'count', coalesce(s.count, 0),
  'minors', coalesce(s.minors, 0), 'experienced', coalesce(s.experienced, 0),
  'unknown_experience', coalesce(s.unknown_experience, 0), 'fastest_minutes', s.fastest_minutes, 'within_hour', coalesce(s.within_hour, 0)
) order by s.count desc nulls last, g.name), '[]'::jsonb)
from public.busbuds_groups g left join summaries s on s.group_id = g.id
where g.season_year = selected_year and g.merged_into is null
$$;

create function public.busbuds_dashboard(selected_year integer)
returns jsonb language sql stable set search_path = ''
as $$
with local_day as (select (now() at time zone 'Europe/Copenhagen')::date as today),
totals as (
  select count(*) as total,
    count(*) filter (where a.age < 18) as minor,
    count(*) filter (where a.age >= 18) as adult,
    count(*) filter (where (a.created_at at time zone 'Europe/Copenhagen')::date = l.today) as today,
    count(*) filter (where a.created_at >= ((l.today - 6)::timestamp at time zone 'Europe/Copenhagen')) as last_seven,
    count(*) filter (where a.is_group) as in_group,
    count(*) filter (where not a.is_group) as individual,
    count(distinct a.group_id) as unique_groups,
    count(*) filter (where a.experienced) as experienced,
    count(*) filter (where not a.experienced) as inexperienced,
    count(*) filter (where a.experienced is null) as unknown_experience
  from public.busbuds_applications a cross join local_day l where a.season_year = selected_year
), daily_counts as (
  select (a.created_at at time zone 'Europe/Copenhagen')::date as day, count(*) as count
  from public.busbuds_applications a cross join local_day l
  where a.season_year = selected_year and a.created_at >= ((l.today - 13)::timestamp at time zone 'Europe/Copenhagen')
  group by 1
), days as (
  select today - delta as day from local_day cross join generate_series(0, 13) delta
), recent as (
  select id, full_name, age, status, created_at
  from public.busbuds_applications where season_year = selected_year
  order by created_at desc, id limit 6
), groups as (
  select a.created_at - lag(a.created_at) over (partition by a.group_id order by a.created_at) as gap
  from public.busbuds_applications a where a.season_year = selected_year and a.group_id is not null
)
select (select to_jsonb(totals) from totals) || jsonb_build_object(
  'daily', (select jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(c.count, 0)) order by d.day) from days d left join daily_counts c on c.day = d.day),
  'recent', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id) from recent r), '[]'::jsonb),
  'group_pairs', (select count(gap) from groups),
  'within_hour', (select count(*) from groups where gap <= interval '1 hour'),
  'median_minutes', (select round((extract(epoch from percentile_cont(0.5) within group (order by gap)) / 60)::numeric, 1) from groups)
)
$$;

revoke all on function public.busbuds_search(integer, jsonb, text, boolean, integer, integer),
  public.busbuds_group_report(integer), public.busbuds_dashboard(integer) from public, anon, authenticated, service_role;
grant execute on function public.busbuds_search(integer, jsonb, text, boolean, integer, integer),
  public.busbuds_group_report(integer), public.busbuds_dashboard(integer) to authenticated;

create function public.busbuds_set_status(target_ids uuid[], target_status text, selected_year integer)
returns void language sql set search_path = ''
as $$
  update public.busbuds_applications
  set status = target_status
  where id = any(target_ids) and season_year = selected_year and status is distinct from target_status
$$;
revoke all on function public.busbuds_set_status(uuid[], text, integer) from public, anon, authenticated, service_role;
grant execute on function public.busbuds_set_status(uuid[], text, integer) to authenticated;
