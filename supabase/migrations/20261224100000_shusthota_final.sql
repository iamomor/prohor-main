-- Shusthota final backend round. Idempotent; run by the owner on prahor-mvp.
-- Until this is applied the API falls back honestly: consents list uses the
-- legacy capped RPC (total null), record verification uses the capped full
-- list, and grant caps are enforced by the API layer alone.
begin;

-- 1) Paged active-consent list with the full total (GET /api/consents).
--    Owner is derived from auth.uid(); approved mother membership required,
--    exactly as mvp_care_list_consents (20261224030000).
create or replace function public.mvp_care_list_consents_page(
  p_limit integer default 50,
  p_after_created_at timestamptz default null,
  p_after_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); items jsonb; total_count bigint; last_created timestamptz; last_id uuid; has_more boolean;
begin
  if actor_id is null or not public.mvp_private_is_mother() then
    raise exception using errcode='42501',message='Access denied';
  end if;
  if p_limit is null or p_limit not between 1 and 100
    or (p_after_id is null)<>(p_after_created_at is null) then
    raise exception using errcode='22023',message='Invalid page';
  end if;
  select count(*) into total_count
    from prohor_care.consent_grants c
    where c.owner_user_id=actor_id and c.revoked_at is null
      and c.starts_at<=clock_timestamp() and c.expires_at>clock_timestamp();
  select coalesce(jsonb_agg(prohor_care.consent_dto(g) order by g.created_at desc, g.id desc),'[]'::jsonb),
         (array_agg(g.created_at order by g.created_at desc, g.id desc))[cardinality(array_agg(g.id))],
         (array_agg(g.id order by g.created_at desc, g.id desc))[cardinality(array_agg(g.id))]
    into items, last_created, last_id
    from (
      select c.* from prohor_care.consent_grants c
      where c.owner_user_id=actor_id and c.revoked_at is null
        and c.starts_at<=clock_timestamp() and c.expires_at>clock_timestamp()
        and (p_after_id is null or (c.created_at,c.id)<(p_after_created_at,p_after_id))
      order by c.created_at desc, c.id desc
      limit p_limit
    ) g;
  has_more := last_id is not null and exists(
    select 1 from prohor_care.consent_grants c
    where c.owner_user_id=actor_id and c.revoked_at is null
      and c.starts_at<=clock_timestamp() and c.expires_at>clock_timestamp()
      and (c.created_at,c.id)<(last_created,last_id));
  return jsonb_build_object(
    'items', items,
    'total', total_count,
    'nextCursor', case when has_more
      then jsonb_build_object('createdAt',last_created,'id',last_id)::text else null end);
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;
alter function public.mvp_care_list_consents_page(integer,timestamptz,uuid) owner to postgres;
revoke all on function public.mvp_care_list_consents_page(integer,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.mvp_care_list_consents_page(integer,timestamptz,uuid) to authenticated;

-- 2) Targeted shareable-record check: one record by type/id, owner-only.
--    The full list (mvp_care_shareable_records) is capped at her 100 newest
--    records across types, so verifying an older check-in against it fails
--    even though the record is hers. Same projections as the full list.
create or replace function public.mvp_care_shareable_record(p_record_type text, p_record_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor('mother'); result jsonb;
begin
  if p_record_type is null or p_record_id is null then
    raise exception using errcode='22023',message='Invalid record';
  end if;
  select jsonb_build_object('record',x.record,'recordedAt',x.stamp,'dataMode','synthetic') into result from (
    select jsonb_build_object('type','pregnancy_record','id',r.id,'fields',jsonb_build_object('label',r.label,'estimatedDueDate',r.estimated_due_date,'lastMenstrualPeriodDate',r.last_menstrual_period_date)) record,r.created_at stamp
      from public.pregnancy_records r where r.owner_user_id=actor_id and p_record_type='pregnancy_record' and r.id=p_record_id
    union all select jsonb_build_object('type','baby_record','id',r.id,'fields',jsonb_build_object('label',r.label,'birthDate',r.birth_date)),r.created_at
      from public.baby_records r where r.owner_user_id=actor_id and p_record_type='baby_record' and r.id=p_record_id
    union all select jsonb_build_object('type','maternal_condition','id',r.id,'fields',jsonb_build_object('label',r.label,'documentedAt',r.documented_at)),r.created_at
      from public.maternal_conditions r where r.owner_user_id=actor_id and p_record_type='maternal_condition' and r.id=p_record_id
    union all select jsonb_build_object('type','maternal_observation','id',r.id,'fields',jsonb_build_object('measurement',jsonb_build_object('kind',r.kind,'value',r.value,'unit',r.unit),'observedAt',r.observed_at,'provenance',jsonb_build_object('source',r.source,'verification',r.verification,'recordedAt',r.recorded_at))),r.created_at
      from public.health_observations r where r.owner_user_id=actor_id and p_record_type='maternal_observation' and r.id=p_record_id
    union all select jsonb_build_object('type','maternal_symptom_note','id',r.id,'fields',jsonb_build_object('note',r.note,'occurredAt',r.occurred_at)),r.created_at
      from public.maternal_symptom_notes r where r.owner_user_id=actor_id and p_record_type='maternal_symptom_note' and r.id=p_record_id
    union all select jsonb_build_object('type','baby_observation','id',r.id,'fields',jsonb_build_object('measurement',jsonb_build_object('kind',r.kind,'value',r.value,'unit',r.unit),'observedAt',r.observed_at,'provenance',jsonb_build_object('source',r.source,'verification',r.verification,'recordedAt',r.recorded_at))),r.created_at
      from public.baby_observations r where r.owner_user_id=actor_id and p_record_type='baby_observation' and r.id=p_record_id
    union all select jsonb_build_object('type','wellness_entry','id',r.id,'fields',jsonb_build_object('mood',r.mood,'energy',r.energy,'activityNote',r.activity_note,'restNote',r.rest_note,'occurredAt',r.occurred_at)),r.created_at
      from public.wellness_entries r where r.owner_user_id=actor_id and p_record_type='wellness_entry' and r.id=p_record_id
    limit 1) x;
  return result;
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;
alter function public.mvp_care_shareable_record(text,uuid) owner to postgres;
revoke all on function public.mvp_care_shareable_record(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.mvp_care_shareable_record(text,uuid) to authenticated;

-- 3) Grant duration caps in the creation RPC: start at most a day ahead of
--    the server clock, total run at most 30 days. Body otherwise identical
--    to 20261118040000; the caps sit after the idempotent-replay check so a
--    retry of an already-created grant still returns it. Coordinated
--    requests already cap expiry at 30 days and start at clock time, so
--    they pass unchanged.
create or replace function public.mvp_care_create_consent(
  p_grantee_user_id uuid, p_record_type text, p_record_id uuid, p_fields text[],
  p_purpose text, p_starts_at timestamptz, p_expires_at timestamptz,
  p_review_confirmed boolean, p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor('mother'); g prohor_care.consent_grants;
  original prohor_care.mutation_receipts; canonical_fields text[];
begin
  if p_review_confirmed is distinct from true or not prohor_care.valid_fields(p_record_type,p_fields)
    or p_grantee_user_id is null or p_record_id is null or p_grantee_user_id=actor_id
    or p_purpose is null or char_length(btrim(p_purpose)) not between 1 and 300
    or p_starts_at is null or p_expires_at is null or not isfinite(p_starts_at) or not isfinite(p_expires_at)
    or p_expires_at<=p_starts_at then raise exception using errcode='22023',message='Invalid request'; end if;
  select array_agg(f order by f) into canonical_fields from unnest(p_fields) f;
  perform prohor_care.lock_retry(actor_id,'consent.create',p_idempotency_key);
  select * into original from prohor_care.mutation_receipts where actor_user_id=actor_id
    and operation='consent.create' and idempotency_key=p_idempotency_key;
  if found then
    select * into strict g from prohor_care.consent_grants where id=original.grant_id and owner_user_id=actor_id for share;
    if (g.grantee_user_id,g.record_type,g.record_id,g.fields,g.purpose,g.starts_at,g.expires_at)
      is distinct from (p_grantee_user_id,p_record_type,p_record_id,canonical_fields,btrim(p_purpose),p_starts_at,p_expires_at)
      then raise exception using errcode='40001',message='Retry conflict'; end if;
    return prohor_care.consent_dto(g);
  end if;
  if p_starts_at>clock_timestamp()+interval '1 day'
    or p_expires_at-p_starts_at>interval '30 days'
    then raise exception using errcode='22023',message='Consent window too long'; end if;
  perform prohor_care.recipient(p_grantee_user_id);
  if p_expires_at<=clock_timestamp() then raise exception using errcode='22023',message='Expired consent'; end if;
  insert into prohor_care.consent_grants(owner_user_id,grantee_user_id,record_type,record_id,fields,purpose,starts_at,expires_at)
    values(actor_id,p_grantee_user_id,p_record_type,p_record_id,canonical_fields,btrim(p_purpose),p_starts_at,p_expires_at) returning * into g;
  insert into prohor_care.mutation_receipts(actor_user_id,operation,idempotency_key,grant_id)
    values(actor_id,'consent.create',p_idempotency_key,g.id);
  insert into prohor_care.audit_events(actor_user_id,owner_user_id,resource_id,action) values(actor_id,actor_id,g.id,'consent.created');
  return prohor_care.consent_dto(g);
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;
alter function public.mvp_care_create_consent(uuid,text,uuid,text[],text,timestamptz,timestamptz,boolean,uuid) owner to postgres;
revoke all on function public.mvp_care_create_consent(uuid,text,uuid,text[],text,timestamptz,timestamptz,boolean,uuid) from public,anon,authenticated,service_role;
grant execute on function public.mvp_care_create_consent(uuid,text,uuid,text[],text,timestamptz,timestamptz,boolean,uuid) to authenticated;

-- Duration cap as a table constraint too (NOT VALID: existing rows are not
-- re-checked, every new grant is). Guarded so re-running is a no-op.
do $$
begin
  if to_regclass('prohor_care.consent_grants') is not null
    and not exists (select 1 from pg_constraint where conname='consent_grants_max_30_days') then
    alter table prohor_care.consent_grants
      add constraint consent_grants_max_30_days
      check (expires_at-starts_at<=interval '30 days') not valid;
  end if;
end $$;

-- 4) History indexes matching the API orderings:
--    (owner, occurred_at desc, id desc) for every Shusthota history table,
--    (owner, created_at desc, id desc) for the consent list. Guarded per
--    table so a partially-migrated database still applies the rest.
do $$
declare t text;
begin
  foreach t in array array['wellness_entries','wellness_diary_entries','hydration_entries',
                           'wellness_habit_events','wellness_activity_preferences'] loop
    if to_regclass('public.'||t) is not null then
      execute format('create index if not exists %I on public.%I(owner_user_id, occurred_at desc, id desc)',
                     t||'_owner_occurred_idx', t);
    end if;
  end loop;
  if to_regclass('prohor_care.consent_grants') is not null then
    create index if not exists consent_grants_owner_created_idx
      on prohor_care.consent_grants(owner_user_id, created_at desc, id desc);
  end if;
  if to_regclass('public.wellness_habits') is not null then
    create index if not exists wellness_habits_owner_id_idx
      on public.wellness_habits(owner_user_id, id);
  end if;
end $$;

notify pgrst,'reload schema';
commit;
