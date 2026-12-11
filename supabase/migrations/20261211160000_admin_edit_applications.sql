-- Administrators can correct an application by hand: contact details, birthday and answers.
-- The age and waiting-list category follow a changed birthday. Every edit is audited.
create or replace function busbuds_private.edit_application(
  target_id uuid,
  new_name text,
  new_email text,
  new_phone text,
  new_answers jsonb,
  new_birth_date date,
  expected_updated_at timestamptz,
  change_note text
) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare app public.busbuds_applications;
declare festival date;
declare next_age integer;
declare saved timestamptz;
begin
  if not busbuds_private.is_admin() then
    raise insufficient_privilege using message = 'Kun administratorer kan rette ansøgninger.';
  end if;
  select * into app from public.busbuds_applications where id = target_id for update;
  if not found then
    raise no_data_found using message = 'Ansøgningen findes ikke længere.';
  end if;
  if expected_updated_at is not null and app.updated_at is distinct from expected_updated_at then
    raise serialization_failure using message = 'Ansøgningen er ændret i mellemtiden. Genindlæs siden, og prøv igen.';
  end if;
  if new_answers is null or jsonb_typeof(new_answers) <> 'object' then
    raise invalid_parameter_value using message = 'Svarene har et ugyldigt format.';
  end if;
  if length(trim(coalesce(new_name, ''))) not between 1 and 180 then
    raise check_violation using message = 'Skriv et navn på højst 180 tegn.';
  end if;
  if trim(coalesce(new_email, '')) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise check_violation using message = 'Skriv en gyldig e-mailadresse.';
  end if;

  next_age := app.age;
  if new_birth_date is not null and new_birth_date is distinct from app.birth_date then
    if new_birth_date > (app.created_at at time zone 'Europe/Copenhagen')::date then
      raise check_violation using message = 'Fødselsdatoen kan ikke ligge efter ansøgningsdatoen.';
    end if;
    select starts_on into festival from public.busbuds_seasons where year = app.season_year;
    next_age := busbuds_private.age_on(new_birth_date, coalesce(festival, (app.created_at at time zone 'Europe/Copenhagen')::date));
    if next_age is null or next_age not between 0 and 120 then
      raise check_violation using message = 'Fødselsdatoen giver en ugyldig alder.';
    end if;
  end if;

  update public.busbuds_applications set
    full_name = trim(new_name),
    email = lower(trim(new_email)),
    phone = nullif(trim(coalesce(new_phone, '')), ''),
    answers = new_answers,
    birth_date = coalesce(new_birth_date, app.birth_date),
    age = next_age
  where id = target_id
  returning updated_at into saved;

  insert into public.busbuds_audit(actor, action) values (auth.uid(), 'busbuds_applications.manual_edit');
  if nullif(btrim(change_note), '') is not null then
    insert into public.busbuds_notes(application_id, body)
    values (target_id, left(btrim(change_note), 6000));
  end if;
  return saved;
end $$;

create or replace function public.busbuds_edit_application(
  target_id uuid,
  new_name text,
  new_email text,
  new_phone text,
  new_answers jsonb,
  new_birth_date date default null,
  expected_updated_at timestamptz default null,
  change_note text default null
) returns timestamptz
language sql security invoker set search_path = ''
as $$
  select busbuds_private.edit_application(
    target_id, new_name, new_email, new_phone, new_answers, new_birth_date, expected_updated_at, change_note
  );
$$;

revoke all on function busbuds_private.edit_application(uuid, text, text, text, jsonb, date, timestamptz, text) from public, anon, service_role;
revoke all on function public.busbuds_edit_application(uuid, text, text, text, jsonb, date, timestamptz, text) from public, anon, service_role;
grant execute on function busbuds_private.edit_application(uuid, text, text, text, jsonb, date, timestamptz, text) to authenticated;
grant execute on function public.busbuds_edit_application(uuid, text, text, text, jsonb, date, timestamptz, text) to authenticated;
