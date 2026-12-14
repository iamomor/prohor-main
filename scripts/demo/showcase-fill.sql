-- Operator-run synthetic fixtures for the explicitly authorized showcase accounts.
-- Run in one transaction; never change JWT claims, RLS, roles, passwords or existing consent.
-- Render the two JSON placeholders from validated live public API responses before running.
begin;
do $fixture$
declare
  mother uuid; person record; provider record; parent uuid; child uuid; connection uuid;
  request_id uuid; assignment_id uuid; receipt_id uuid; grant_id uuid; shared_parent uuid;
  item record; workflow text; sample_purpose text; selected jsonb; current_plan jsonb;
  today date := (now() at time zone 'Asia/Dhaka')::date;
  places jsonb := $places$__PLACES__$places$::jsonb;
  barta jsonb := $answer$__BARTA__$answer$::jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('prohor-showcase-fill-v2',0));
  select id into strict mother from auth.users where email='omor@gmail.com';
  if not exists(select 1 from public.profiles where user_id=mother and role='mother') then
    raise exception 'Showcase mother role missing';
  end if;
  if (select count(*) from auth.users where email in ('omor@gmail.com','showcase26.supporter@prohor.demo',
      'showcase26.provider@prohor.demo','showcase26.chw@prohor.demo')) <> 4 then
    raise exception 'Four showcase accounts required';
  end if;
  if jsonb_array_length(places)<2 or barta->'result'->>'status'<>'grounded' then
    raise exception 'Live directory and grounded answer required';
  end if;

  for person in select u.id from auth.users u where u.email in ('omor@gmail.com',
    'showcase26.supporter@prohor.demo','showcase26.provider@prohor.demo','showcase26.chw@prohor.demo') loop
    insert into public.access_preferences(user_id) values(person.id) on conflict(user_id) do nothing;
    select payload into current_plan from public.account_module_drafts where user_id=person.id and module='poth';
    current_plan := coalesce(current_plan,'{"version":1,"places":[],"roles":{"visit":"","birth":"","backup":""},"purpose":"checkup","questions":[],"nightNotes":[],"transport":"","donor":"","bag":[]}'::jsonb);
    if jsonb_array_length(current_plan->'places')=0 then
      current_plan := current_plan || jsonb_build_object('places',places,'roles',jsonb_build_object(
        'visit',places->0->>'id','birth','','backup',places->1->>'id'));
    end if;
    if coalesce(current_plan->>'transport','')='' then
      current_plan := current_plan || '{"transport":"ডেমো: সহায়কের সঙ্গে যাতায়াতের বিকল্প মিলিয়ে নেব।"}'::jsonb;
    end if;
    if coalesce(current_plan->>'donor','')='' then
      current_plan := current_plan || '{"donor":"ডেমো: প্রয়োজনে হাসপাতালের নিয়ম জেনে যোগাযোগ করব; কোনো দাতা নিশ্চিত নয়।"}'::jsonb;
    end if;
    if jsonb_array_length(current_plan->'bag')=0 then current_plan:=current_plan||'{"bag":["records","phone"]}'::jsonb; end if;
    if jsonb_array_length(coalesce(current_plan->'nightNotes','[]'))=0 then
      current_plan:=current_plan||'{"nightNotes":["ডেমো: যাওয়ার আগে সেবার সময় ও প্রবেশপথ ফোনে নিশ্চিত করব।"]}'::jsonb;
    end if;
    if not(current_plan?'checklist') then
      current_plan:=current_plan||'{"checklist":[true,false,true,false,false,true,false,true]}'::jsonb;
    end if;
    insert into public.account_module_drafts(user_id,module,payload) values(person.id,'poth',current_plan)
      on conflict(user_id,module) do update set payload=excluded.payload,updated_at=now();
    insert into public.account_module_drafts(user_id,module,payload) values
      (person.id,'barta','{"question":"What is antenatal care?"}'),
      (person.id,'shonket','{"message":"SHOWCASE V2 · কৃত্রিম সাধারণ সহায়তার অনুরোধ; লিখিত যোগাযোগ চাই।"}'),
      (person.id,'bujhi','{"label":"Fictional sample · Hemoglobin","value":"11.4","unit":"g/dL","observedOn":"2025-01-14"}')
      on conflict(user_id,module) do nothing;
    insert into public.barta_history(user_id,id,conversation_id,question,language,result)
      values(person.id,overlay(overlay(md5('showcase-v2-turn:'||person.id) placing '4' from 13 for 1) placing '8' from 17 for 1)::uuid,
        overlay(overlay(md5('showcase-v2-chat:'||person.id) placing '4' from 13 for 1) placing '8' from 17 for 1)::uuid,
        barta->>'question',barta->>'language',barta->'result') on conflict(user_id,id) do nothing;
  end loop;

  select id into parent from public.pregnancy_records where owner_user_id=mother and label='Current pregnancy (demo)' order by created_at desc limit 1;
  if parent is null then
    insert into public.pregnancy_records(owner_user_id,label,last_menstrual_period_date,estimated_due_date,recorded_by_user_id,source_note)
      values(mother,'Current pregnancy (demo)',today-182,today+98,mother,'Synthetic showcase fixture v2') returning id into parent;
  end if;
  for item in select d, v.kind, v.value, v.unit from generate_series(0,3) d cross join
    (values('weight','62.0','kg'),('temperature','36.7','Cel'),('glucose','92','mg/dL'),
      ('systolic_blood_pressure','112','mm[Hg]'),('diastolic_blood_pressure','72','mm[Hg]'),
      ('hemoglobin','11.4','g/dL')) v(kind,value,unit) loop
    insert into public.health_observations(owner_user_id,pregnancy_id,kind,value,unit,observed_at,recorded_by_user_id,source_note)
      select mother,parent,item.kind,item.value,item.unit,
        (today-item.d*7)::timestamp at time zone 'Asia/Dhaka',mother,'Synthetic showcase fixture v2 · week '||item.d
      where not exists(select 1 from public.health_observations where owner_user_id=mother and pregnancy_id=parent
        and kind=item.kind and source_note='Synthetic showcase fixture v2 · week '||item.d);
  end loop;
  select id into child from public.baby_records where owner_user_id=mother and label='Newborn showcase (synthetic)' limit 1;
  if child is null then
    insert into public.baby_records(owner_user_id,label,birth_date) values(mother,'Newborn showcase (synthetic)',today-21) returning id into child;
  end if;
  for item in select * from (values
    ('weight','3.8','kg'),('length','52','cm'),('head_circumference','35','cm'),
    ('temperature','36.8','Cel'),('feeding','15','min'),('sleep','90','min'),
    ('diaper_wet','2','{count}'),('diaper_dirty','1','{count}'),
    ('vaccine_dose','ডেমো: টিকার কার্ডে লেখা নমুনা এন্ট্রি',null),
    ('vaccine_missed','ডেমো: পরের সাক্ষাতে টিকার কার্ড মিলিয়ে নেব',null),
    ('milestone','ডেমো: পরিচর্যাকারীর পর্যবেক্ষণ লেখা হয়েছে',null)
  ) v(kind,value,unit) loop
    insert into public.baby_observations(owner_user_id,baby_id,kind,value,unit,observed_at,recorded_by_user_id,source_note)
      select mother,child,item.kind,item.value,item.unit,now()-interval '1 hour',mother,'Synthetic showcase fixture v2'
      where not exists(select 1 from public.baby_observations where baby_id=child and kind=item.kind and source_note='Synthetic showcase fixture v2');
  end loop;
  for item in select d, v.metric, v.value from generate_series(0,6) d cross join
    (values('sleep_minutes',450),('steps',1800),('active_minutes',15),('pulse_bpm',78)) v(metric,value) loop
    insert into public.jibonrekha_daily_entries(owner_user_id,local_date,metric,value)
      values(mother,today-item.d,item.metric,item.value) on conflict do nothing;
  end loop;
  select id into shared_parent from public.pregnancy_records where owner_user_id=mother
    and label='SHOWCASE V2 shared pregnancy (synthetic)' and source_note='Synthetic showcase fixture v2' limit 1;
  if shared_parent is null then
    insert into public.pregnancy_records(owner_user_id,label,last_menstrual_period_date,estimated_due_date,recorded_by_user_id,source_note)
      values(mother,'SHOWCASE V2 shared pregnancy (synthetic)',today-182,today+98,mother,'Synthetic showcase fixture v2') returning id into shared_parent;
  end if;
  insert into public.maternal_conditions(owner_user_id,pregnancy_id,label,documented_at,recorded_by_user_id,source_note)
    select mother,shared_parent,'Synthetic showcase fixture v2 · self-reported care note',now(),mother,'Synthetic showcase fixture v2'
    where not exists(select 1 from public.maternal_conditions where pregnancy_id=shared_parent and source_note='Synthetic showcase fixture v2');
  insert into public.maternal_symptom_notes(owner_user_id,pregnancy_id,note,occurred_at)
    select mother,shared_parent,'Synthetic showcase fixture v2 · সাধারণ সাক্ষাতের প্রস্তুতির কথা লিখেছি।',now()
    where not exists(select 1 from public.maternal_symptom_notes where pregnancy_id=shared_parent and note='Synthetic showcase fixture v2 · সাধারণ সাক্ষাতের প্রস্তুতির কথা লিখেছি।');
  insert into public.health_observations(owner_user_id,pregnancy_id,kind,value,unit,observed_at,recorded_by_user_id,source_note)
    select mother,shared_parent,'hemoglobin','11.4','g/dL',now()-interval '1 hour',mother,'Synthetic showcase fixture v2 · shared report value'
    where not exists(select 1 from public.health_observations where pregnancy_id=shared_parent and source_note='Synthetic showcase fixture v2 · shared report value');
  insert into public.wellness_entries(owner_user_id,occurred_at,mood,energy,activity_note)
    select mother,now()-interval '1 hour','mixed','medium','Synthetic showcase fixture v2 · shared wellness'
    where not exists(select 1 from public.wellness_entries where owner_user_id=mother and activity_note='Synthetic showcase fixture v2 · shared wellness');

  -- Requests are clearly labelled operator-created synthetic fixtures, never clinician acknowledgements.
  -- Real demo-provider sign-ins subsequently perform acknowledge/respond through ordinary APIs.
  for provider in select u.id from auth.users u join public.profiles p on p.user_id=u.id and p.role='provider'
    join prohor_care.provider_approvals a on a.user_id=u.id and a.revoked_at is null and a.mode='simulated'
    where u.email in ('showcase26.provider@prohor.demo','showcase26.chw@prohor.demo') loop
    foreach workflow in array array['bondhon','shonket'] loop
      sample_purpose := 'SHOWCASE V2 synthetic operator fixture · '||workflow;
      if exists(select 1 from prohor_care.support_requests where owner_user_id=mother and recipient_user_id=provider.id and purpose=sample_purpose) then continue; end if;
      insert into prohor_care.support_requests(owner_user_id,recipient_user_id,message,method,purpose,workflow,concern_types,onset)
        values(mother,provider.id,'SHOWCASE V2 · কৃত্রিম ডেমো প্রস্তুতির অনুরোধ। বাস্তব রোগীর অনুরোধ নয়। লিখিত নমুনা উত্তর দিন।',
          'text',sample_purpose,workflow,case when workflow='shonket' then array['other'] else '{}'::text[] end,null) returning id into request_id;
      insert into prohor_care.assignments(request_id,owner_user_id,recipient_user_id,purpose)
        values(request_id,mother,provider.id,sample_purpose) returning id into assignment_id;
      insert into prohor_care.queue_receipts(request_id,assignment_id) values(request_id,assignment_id) returning id into receipt_id;
      selected := '[]'::jsonb;
      if workflow='bondhon' then
        selected:=jsonb_build_array(jsonb_build_object('type','pregnancy_record','id',parent,'fields',jsonb_build_array('label','estimatedDueDate')));
        insert into prohor_care.consent_grants(owner_user_id,grantee_user_id,record_type,record_id,fields,purpose,starts_at,expires_at)
          values(mother,provider.id,'pregnancy_record',parent,array['label','estimatedDueDate'],sample_purpose,now(),now()+interval '29 days') returning id into grant_id;
        insert into prohor_care.request_grants(request_id,grant_id,owner_user_id,recipient_user_id,purpose)
          values(request_id,grant_id,mother,provider.id,sample_purpose);
      end if;
      insert into prohor_care.request_permissions(request_id,terms_version,expires_at,allow_replies,language,accommodations,selection)
        values(request_id,case when workflow='bondhon' then 'bondhon-demo-2026-11-19' else 'shonket-demo-2026-11-20' end,
          now()+interval '29 days',workflow='bondhon','bn',array['written'],selected);
      insert into prohor_care.request_events(request_id,actor_user_id,status,request_revision) values(request_id,mother,'submitted',1);
      insert into prohor_care.request_events(request_id,actor_user_id,status,request_revision,receipt_id) values(request_id,mother,'delivered',2,receipt_id);
      update prohor_care.support_requests set status='delivered',revision=2,updated_at=now() where id=request_id;
    end loop;
    sample_purpose := 'SHOWCASE V2 all seven authorized record types';
    if not exists(select 1 from prohor_care.support_requests where owner_user_id=mother and recipient_user_id=provider.id and purpose=sample_purpose) then
      select jsonb_agg(jsonb_build_object('type',s.kind,'id',s.id,'fields',s.fields)) into selected from (
        select 'pregnancy_record' kind,shared_parent id,array['label','estimatedDueDate'] fields
        union all select 'baby_record',child,array['label','birthDate']
        union all select 'maternal_condition',(select id from public.maternal_conditions where owner_user_id=mother and pregnancy_id=shared_parent and source_note='Synthetic showcase fixture v2' limit 1),array['label','documentedAt']
        union all select 'maternal_observation',(select id from public.health_observations where owner_user_id=mother and pregnancy_id=shared_parent and source_note='Synthetic showcase fixture v2 · shared report value' limit 1),array['measurement','observedAt','provenance']
        union all select 'maternal_symptom_note',(select id from public.maternal_symptom_notes where owner_user_id=mother and pregnancy_id=shared_parent and note='Synthetic showcase fixture v2 · সাধারণ সাক্ষাতের প্রস্তুতির কথা লিখেছি।' limit 1),array['note','occurredAt']
        union all select 'baby_observation',(select id from public.baby_observations where owner_user_id=mother and baby_id=child and kind='weight' and source_note='Synthetic showcase fixture v2' limit 1),array['measurement','observedAt','provenance']
        union all select 'wellness_entry',(select id from public.wellness_entries where owner_user_id=mother and activity_note='Synthetic showcase fixture v2 · shared wellness' limit 1),array['mood','energy','occurredAt']
      ) s where s.id is not null;
      if jsonb_array_length(selected)<>7 then raise exception 'Seven synthetic source records required'; end if;
      insert into prohor_care.support_requests(owner_user_id,recipient_user_id,message,method,purpose)
        values(mother,provider.id,'SHOWCASE V2 · সাত ধরনের কৃত্রিম রেকর্ডের পর্যালোচনার ডেমো। ব্যক্তিগত ডায়েরি বা কথোপকথন শেয়ার হয়নি।','text',sample_purpose) returning id into request_id;
      for item in select value from jsonb_array_elements(selected) loop
        insert into prohor_care.consent_grants(owner_user_id,grantee_user_id,record_type,record_id,fields,purpose,starts_at,expires_at)
          values(mother,provider.id,item.value->>'type',(item.value->>'id')::uuid,array(select jsonb_array_elements_text(item.value->'fields')),sample_purpose,now(),now()+interval '29 days') returning id into grant_id;
        insert into prohor_care.request_grants(request_id,grant_id,owner_user_id,recipient_user_id,purpose)
          values(request_id,grant_id,mother,provider.id,sample_purpose);
      end loop;
      insert into prohor_care.assignments(request_id,owner_user_id,recipient_user_id,purpose)
        values(request_id,mother,provider.id,sample_purpose) returning id into assignment_id;
      insert into prohor_care.queue_receipts(request_id,assignment_id) values(request_id,assignment_id) returning id into receipt_id;
      insert into prohor_care.request_permissions(request_id,terms_version,expires_at,allow_replies,language,accommodations,selection)
        values(request_id,'bondhon-demo-2026-11-19',now()+interval '29 days',true,'bn',array['written'],selected);
      insert into prohor_care.request_events(request_id,actor_user_id,status,request_revision) values(request_id,mother,'submitted',1);
      insert into prohor_care.request_events(request_id,actor_user_id,status,request_revision,receipt_id) values(request_id,mother,'delivered',2,receipt_id);
      update prohor_care.support_requests set status='delivered',revision=2 where id=request_id;
    end if;
  end loop;
  if (select count(*) from prohor_care.support_requests where owner_user_id=mother and purpose like 'SHOWCASE V2 synthetic operator fixture%')<>4 then
    raise exception 'Two approved providers and four fixture requests required';
  end if;

  select c.id into connection from public.supporter_connections c join auth.users u on u.id=c.supporter_id
    where c.mother_id=mother and u.email='showcase26.supporter@prohor.demo' and c.accepted_at is not null
      and c.revoked_at is null and c.expires_at>now() and 'care_coordination'=any(c.scopes) limit 1;
  if connection is null then raise exception 'Existing approved supporter connection required'; end if;
  for item in select unnest(array['transport','hospital_bag','appointment_logistics','daily_help','review_plan_item']) kind loop
    insert into public.supporter_tasks(connection_id,mother_id,supporter_id,kind,note,note_visible)
      select connection,mother,c.supporter_id,item.kind,'SHOWCASE V2 · কৃত্রিম কাজ: '||item.kind,item.kind<>'daily_help'
      from public.supporter_connections c where c.id=connection and not exists(
        select 1 from public.supporter_tasks where connection_id=connection and note='SHOWCASE V2 · কৃত্রিম কাজ: '||item.kind);
  end loop;
end $fixture$;
commit;
