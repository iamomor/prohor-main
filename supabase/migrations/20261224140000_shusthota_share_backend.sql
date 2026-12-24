-- Shusthota share/reminder/backend round. Idempotent; run by the owner on
-- prahor-mvp. Nothing is deleted. Until this is applied the API/client fall
-- back honestly: recipients without canReceiveRecords are still offered
-- (only explicit false is barred), grant names come from the recipients
-- DTO, and habit cap/duplicate guards are API-layer only.
begin;

-- 1) Care recipients DTO, re-asserted: canReceiveRecords is always present
--    (true only for doctor kind; a CHW is explicit false) and displayName
--    is never blank (profile name, else organization, else a plain label),
--    so a connected doctor never renders as an unnamed recipient.
create or replace function public.mvp_care_recipients()
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor('mother'); result jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.user_id,
    'displayName',coalesce(nullif(btrim(p.display_name),''),nullif(btrim(app.organization),''),'Connected provider'),
    'providerMode','simulated',
    'canReceiveRecords','doctor'=any(app.kinds)
  ) order by p.user_id),'[]'::jsonb)
  into result from prohor_care.provider_approvals a join public.profiles p on p.user_id=a.user_id
    join auth.users u on u.id=p.user_id
    join public.account_role_memberships m on m.user_id=p.user_id and m.role='provider'
    join public.provider_applications app on app.user_id=p.user_id
  where a.revoked_at is null and a.approved_at<=clock_timestamp() and m.status='approved' and app.status='approved'
    and app.mode='simulated' and u.email_confirmed_at is not null and u.email is not null and not coalesce(u.is_anonymous,false);
  return result;
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;
alter function public.mvp_care_recipients() owner to postgres;
revoke all on function public.mvp_care_recipients() from public,anon,authenticated,service_role;
grant execute on function public.mvp_care_recipients() to authenticated;

-- 2) Paged consent list (20261224130000 contract) plus granteeDisplayName,
--    so a share to a supporter/CHW — who is not in the care-recipients
--    DTO — still shows a name and is never grouped as "no named recipient"
--    (the bulk-stop group). Revoked/expired/closed-request grants stay
--    excluded exactly as before.
create or replace function public.mvp_care_list_consents_page(
  p_limit integer default 200, p_after_created_at timestamptz default null, p_after_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); items jsonb; total_count bigint; last_created timestamptz; last_id uuid; has_more boolean;
begin
  if actor_id is null or not public.mvp_private_is_mother() then
    raise exception using errcode='42501',message='Access denied';
  end if;
  if p_limit is null or p_limit not between 1 and 200
     or (p_after_created_at is null) <> (p_after_id is null)
     or (p_after_created_at is not null and not isfinite(p_after_created_at)) then
    raise exception using errcode='22023',message='Invalid page'; end if;
  select count(*) into total_count
    from prohor_care.consent_grants c
    where c.owner_user_id = actor_id
      and c.revoked_at is null
      and c.starts_at <= clock_timestamp()
      and c.expires_at > clock_timestamp()
      and (exists(
            select 1 from prohor_care.request_grants l
              join prohor_care.support_requests r on r.id = l.request_id
              left join prohor_care.request_permissions p on p.request_id = r.id
             where l.grant_id = c.id and r.status <> 'closed'
               and (p.request_id is null or p.revoked_at is null))
           or not exists(
            select 1 from prohor_care.request_grants l where l.grant_id = c.id));
  select coalesce(jsonb_agg(x.dto order by x.created_at desc, x.id desc), '[]'::jsonb),
         (array_agg(x.created_at order by x.created_at desc, x.id desc))[p_limit],
         (array_agg(x.id order by x.created_at desc, x.id desc))[p_limit],
         count(*) > p_limit
    into items, last_created, last_id, has_more
    from (
      select c.created_at, c.id,
        prohor_care.consent_dto(c) || jsonb_build_object(
          'standalone', active.request_id is null and not exists(
            select 1 from prohor_care.request_grants l where l.grant_id = c.id),
          'requestId', active.request_id,
          'granteeDisplayName', (select nullif(btrim(p.display_name),'')
                                   from public.profiles p where p.user_id = c.grantee_user_id)) as dto
      from prohor_care.consent_grants c
      left join lateral (
        select l.request_id from prohor_care.request_grants l
          join prohor_care.support_requests r on r.id = l.request_id
          left join prohor_care.request_permissions p on p.request_id = r.id
         where l.grant_id = c.id and r.status <> 'closed'
           and (p.request_id is null or p.revoked_at is null)
         order by r.created_at desc limit 1
      ) active on true
      where c.owner_user_id = actor_id
        and c.revoked_at is null
        and c.starts_at <= clock_timestamp()
        and c.expires_at > clock_timestamp()
        and (active.request_id is not null or not exists(
          select 1 from prohor_care.request_grants l where l.grant_id = c.id))
        and (p_after_id is null or (c.created_at, c.id) < (p_after_created_at, p_after_id))
      order by c.created_at desc, c.id desc
      limit p_limit + 1
    ) x;
  if has_more then
    select coalesce(jsonb_agg(elem order by ord), '[]'::jsonb) into items
      from jsonb_array_elements(items) with ordinality as e(elem, ord) where ord <= p_limit;
  end if;
  return jsonb_build_object(
    'items', items,
    'total', total_count,
    'nextCursor', case when has_more
      then jsonb_build_object('createdAt', last_created, 'id', last_id)::text else null end);
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;
alter function public.mvp_care_list_consents_page(integer,timestamptz,uuid) owner to postgres;
revoke all on function public.mvp_care_list_consents_page(integer,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.mvp_care_list_consents_page(integer,timestamptz,uuid) to authenticated;

-- 3) Consent start cap as a table constraint too (NOT VALID: existing rows
--    are not re-checked). A grant may not start more than a day after it
--    was created, so no far-future scheduled share can be minted by any
--    path, direct table access included. Guarded so re-running is a no-op.
do $$
begin
  if to_regclass('prohor_care.consent_grants') is not null
    and not exists (select 1 from pg_constraint where conname='consent_grants_start_within_1_day') then
    alter table prohor_care.consent_grants
      add constraint consent_grants_start_within_1_day
      check (starts_at <= created_at + interval '1 day') not valid;
  end if;
end $$;

-- 4) Diary idempotency, idempotently: 20261224010000 adds retry_key without
--    IF NOT EXISTS, so a partially-applied database could not re-run it.
--    This converges every state (column/index/grant) safely.
alter table public.wellness_diary_entries add column if not exists retry_key uuid;
create unique index if not exists wellness_diary_entries_owner_retry_key_idx
    on public.wellness_diary_entries(owner_user_id, retry_key)
    where retry_key is not null;
grant insert (retry_key) on public.wellness_diary_entries to authenticated;

-- 5) Habit cap + duplicate guard in the database: the API check races
--    across devices and direct PostgREST inserts bypass it entirely. The
--    trigger serializes inserts per owner (advisory xact lock), then
--    enforces the same 50-active cap and normalized-label uniqueness
--    among active habits. Duplicate raises 23505 (the API returns the
--    existing habit); cap raises 23514 (the API answers the cap message).
create or replace function public.mvp_guard_habit_insert() returns trigger
language plpgsql set search_path='' as $$
declare active_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('wellness_habits:' || new.owner_user_id::text));
  select count(*) into active_count
    from public.wellness_habits h
   where h.owner_user_id = new.owner_user_id
     and not exists (select 1 from public.wellness_habit_events e
                      where e.habit_id = h.id and e.owner_user_id = h.owner_user_id
                        and e.event_type = 'archived');
  if exists (
    select 1 from public.wellness_habits h
     where h.owner_user_id = new.owner_user_id
       and lower(btrim(regexp_replace(h.label, '\s+', ' ', 'g')))
           = lower(btrim(regexp_replace(new.label, '\s+', ' ', 'g')))
       and not exists (select 1 from public.wellness_habit_events e
                        where e.habit_id = h.id and e.owner_user_id = h.owner_user_id
                          and e.event_type = 'archived')
  ) then
    raise exception using errcode='23505', message='Duplicate active habit label';
  end if;
  if active_count >= 50 then
    raise exception using errcode='23514', message='Active habit cap reached';
  end if;
  return new;
end;
$$;
revoke all on function public.mvp_guard_habit_insert() from public, anon, authenticated, service_role;
drop trigger if exists wellness_habits_guard_insert on public.wellness_habits;
create trigger wellness_habits_guard_insert
  before insert on public.wellness_habits
  for each row execute function public.mvp_guard_habit_insert();

notify pgrst, 'reload schema';
commit;
