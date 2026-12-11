begin;
insert into auth.users values ('10000000-0000-0000-0000-000000000001'), ('10000000-0000-0000-0000-000000000002');
insert into public.admin_users(user_id) values ('10000000-0000-0000-0000-000000000001');
insert into public.busbuds_seasons(year, starts_on) values (2027, '2027-06-26'), (2028, null);
insert into public.busbuds_versions(id, season_year, config) values
  ('20000000-0000-0000-0000-000000000027', 2027, '{"steps":[{"id":"age","role":"age","type":"birthdate","required":true,"conditions":[]}],"contact":[],"private_marker":"first"}'),
  ('20000000-0000-0000-0000-000000000028', 2028, '{"steps":[{"id":"age","role":"age","type":"birthdate","required":true,"conditions":[]}],"contact":[],"private_marker":"draft"}');

set local role anon;
do $$
begin
  begin
    perform * from public.busbuds_applications;
    raise exception 'Anonymous applicant read succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.busbuds_application_ages;
    raise exception 'Anonymous birth-date view read succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.busbuds_versions;
    raise exception 'Anonymous draft read succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.busbuds_submit(repeat('a',64), '{}');
    raise exception 'Anonymous direct submission succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.busbuds_edit_application(null, 'Fictional volunteer', 'fake@example.invalid', null, '{}');
    raise exception 'Anonymous application edit succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
do $$
begin
  if public.busbuds_is_admin() or exists (select 1 from public.busbuds_versions) or exists (select 1 from public.busbuds_application_ages) then
    raise exception 'Access granted to signed-in non-admin';
  end if;
  begin
    perform public.busbuds_publish('20000000-0000-0000-0000-000000000028',1,true);
    raise exception 'Non-admin published a form';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.busbuds_edit_application(null, 'Fictional volunteer', 'fake@example.invalid', null, '{}');
    raise exception 'Non-admin reached the application edit';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
select public.busbuds_publish('20000000-0000-0000-0000-000000000027',1,true);
update public.busbuds_site set accepting = true;
do $$
begin
  if not public.busbuds_is_admin() then raise exception 'Admin denied'; end if;
  update public.busbuds_versions set config = '{}' where season_year = 2027;
  if found then raise exception 'Published snapshot changed'; end if;
end $$;

reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$
begin
  if public.busbuds_start(repeat('a',64))->'config'->>'private_marker' is distinct from 'first' then
    raise exception 'Wrong published form response';
  end if;
  perform public.busbuds_start(repeat('b',64));
  perform public.busbuds_start(repeat('c',64));
  perform public.busbuds_start(repeat('d',64));
end $$;

reset role;
update public.busbuds_seasons set minor = 'full', adult = 'open' where year = 2027;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
do $$
begin
  begin
    perform public.busbuds_publish('20000000-0000-0000-0000-000000000028',1,true);
    raise exception 'Publish succeeded without a festival start date';
  exception when raise_exception then
    if sqlerrm not like 'Sæt festivalens første dag%' then raise; end if;
  end;
end $$;
update public.busbuds_seasons set starts_on = '2028-07-01' where year = 2028;
select public.busbuds_publish('20000000-0000-0000-0000-000000000028',1,true);

reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$
declare first_receipt jsonb;
declare applicant jsonb := '{"age":99,"festivalDate":"2027-06-26","name":"Fictional volunteer","email":"fake@example.invalid","isGroup":true,"group":"QA Crew","experience":true,"language":"da","answers":{"age":"2009-06-27","checkbox":false,"choices":["early","late"],"slider":5}}';
begin
  if public.busbuds_start(repeat('a',64), true)->>'year' is distinct from '2027' then raise exception 'Existing application lost original version'; end if;
  if public.busbuds_start(repeat('e',64))->>'year' is distinct from '2028' then raise exception 'New application did not get live version'; end if;
  if public.busbuds_session(repeat('a',64))->>'festivalDate' is distinct from '2027-06-26' then raise exception 'Festival date missing from older session'; end if;
  if public.busbuds_submit(repeat('a',64), applicant || '{"festivalDate":"2027-06-27"}')->>'code' is distinct from 'expired' then
    raise exception 'A changed festival date did not require a retry';
  end if;
  if public.busbuds_submit(repeat('a',64), applicant || '{"answers":{"age":"2009-02-30"}}')->>'code' is distinct from 'invalid' then
    raise exception 'An impossible birth date was accepted';
  end if;
  first_receipt := public.busbuds_submit(repeat('a',64), applicant);
  if first_receipt->>'outcome' is distinct from 'minor_full' then raise exception 'Existing session did not use updated list status'; end if;
  if first_receipt is distinct from public.busbuds_submit(repeat('a',64), '{}'::jsonb) then raise exception 'Idempotency failed'; end if;
  if public.busbuds_submit(repeat('b',64), applicant || jsonb_build_object('group', ' qa  crew ', 'answers', jsonb_set(applicant->'answers', '{age}', '"2009-06-26"'))) ->> 'outcome' is distinct from 'adult_open' then
    raise exception 'Boundary 18 failed';
  end if;
end $$;

reset role;
update public.busbuds_seasons set minor = 'open', adult = 'full' where year = 2027;
set local role service_role;
do $$
declare applicant jsonb := '{"festivalDate":"2027-06-26","name":"Fictional volunteer","email":"fake@example.invalid","isGroup":false,"language":"en","answers":{"age":"2009-06-28"}}';
begin
  if public.busbuds_submit(repeat('c',64), applicant)->>'outcome' is distinct from 'minor_open' then raise exception 'minor_open failed'; end if;
  if public.busbuds_submit(repeat('d',64), applicant || '{"answers":{"age":"2007-06-26"}}')->>'outcome' is distinct from 'adult_full' then raise exception 'adult_full failed'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
do $$
declare found_apps jsonb;
declare applicant public.busbuds_applications;
declare saved_at timestamptz;
begin
  found_apps := public.busbuds_search(2027, '{"minAge":18,"dynamic":[{"id":"choices","op":"includes","value":"late"},{"id":"slider","op":"gte","value":4}]}', 'answer:slider');
  if (found_apps->>'total')::integer is distinct from 1 then raise exception 'Combined application filtering failed: %', found_apps; end if;
  if (select count(*) from public.busbuds_applications) <> 4 then raise exception 'Duplicate or missing applicant'; end if;
  if exists (select 1 from public.busbuds_applications where birth_date is null or answers ? 'age') then
    raise exception 'Birth date is missing or duplicated in stored answers';
  end if;
  if not exists (select 1 from public.busbuds_application_ages where birth_date = '2009-06-26'
      and age_today = extract(year from age((now() at time zone 'Europe/Copenhagen')::date, date '2009-06-26'))
      and age_at_festival = 18) then raise exception 'Admin age view returned incorrect ages'; end if;
  if (public.busbuds_search(2027, '{"adultAtFestival":"true"}', 'age_at_festival')->>'total')::integer <> 2 then
    raise exception 'Festival adult filter failed';
  end if;
  update public.busbuds_seasons set starts_on = '2027-06-25' where year = 2027;
  if not exists (select 1 from public.busbuds_application_ages where birth_date = '2009-06-26'
      and age_at_festival = 17 and outcome = 'adult_open') then
    raise exception 'Festival date update failed to recalculate age or changed historical outcome';
  end if;
  if (public.busbuds_group_report(2027)->0->>'count')::integer is distinct from 2 then raise exception 'Group normalization failed'; end if;
  if (public.busbuds_dashboard(2027)->>'within_hour')::integer is distinct from 1 then raise exception 'Timing metric wrong'; end if;
  select * into strict applicant from public.busbuds_applications where birth_date = '2009-06-27';
  perform public.busbuds_edit_application(applicant.id, applicant.full_name, applicant.email, applicant.phone,
    applicant.answers, null, applicant.updated_at);
  if exists (select 1 from public.busbuds_notes where application_id = applicant.id) then
    raise exception 'Legacy edit unexpectedly created a note';
  end if;
  saved_at := public.busbuds_edit_application(applicant.id, ' Corrected volunteer ', 'EDITED@example.invalid',
    ' 12345678 ', '{"checkbox":true}', '2009-06-25', applicant.updated_at, 'Rettet manuelt: navn og fødselsdato.');
  if not exists (select 1 from public.busbuds_applications where id = applicant.id and full_name = 'Corrected volunteer'
      and email = 'edited@example.invalid' and phone = '12345678' and answers = '{"checkbox":true}'
      and birth_date = '2009-06-25' and age = 18 and category = 'adult'
      and group_id = applicant.group_id and updated_at = saved_at) then
    raise exception 'Application edit did not save the corrected details';
  end if;
  begin
    perform public.busbuds_edit_application(applicant.id, 'Stale edit', applicant.email, null, '{}',
      null, saved_at - interval '1 second', 'Stale edit');
    raise exception 'Stale application edit succeeded';
  exception when serialization_failure then null;
  end;
  if (select count(*) from public.busbuds_notes where application_id = applicant.id) <> 1
      or not exists (select 1 from public.busbuds_notes where application_id = applicant.id
        and author = auth.uid() and body = 'Rettet manuelt: navn og fødselsdato.')
      or (select count(*) from public.busbuds_audit where action = 'busbuds_applications.manual_edit') <> 2 then
    raise exception 'Application edits were not recorded correctly';
  end if;
  perform public.busbuds_set_status(array(select id from public.busbuds_applications), 'review', 2027);
  if (select count(*) from public.busbuds_status_history where new_status = 'review') <> 4 then raise exception 'Audit history did not record status updates'; end if;
  perform public.busbuds_delete_application((select id from public.busbuds_applications limit 1));
  if (select count(*) from public.busbuds_applications) <> 3 then raise exception 'Application deletion failed'; end if;
end $$;
rollback;
