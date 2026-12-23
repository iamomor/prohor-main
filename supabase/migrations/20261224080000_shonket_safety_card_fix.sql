-- Shonket safety-card repair (2026-12-24). NOT YET APPLIED: the owner runs
-- this himself on the prahor-mvp project.
--
-- Live symptom after 20261224060000 (applied in parts, incl. part-5a table
-- creation; 20261218194000 never applied): mother and supporter both get
-- "shared cards could not be checked" and retry fails identically.
-- The list RPC therefore errors for every role. From code alone the exact
-- live cause cannot be distinguished between: a part that did not land
-- (columns / action-check widening / grants / schema-cache reload), a
-- function owner without table access under RLS, or the activeRole gate
-- (profiles.role + approved membership for that one role) rejecting a
-- multi-role account. This migration repairs every one of those classes
-- idempotently, whichever parts actually applied. No data is deleted
-- except the plan contents of a card the mother herself stops sharing.
--
-- Access model (unchanged intent, membership-based like
-- prohor_supporter_connections and the 20261224030000 mother precedent):
-- the mother side requires an approved mother membership, the supporter
-- side an approved supporter membership; when the active workspace role
-- is mother/supporter only that side is listed, exactly as before.
begin;

-- 1) Audit actions used by share/stop-share must be allowed even if the
-- widening in 20261218194000 / 20261224060000 section 5 never landed.
alter table public.account_access_events
  drop constraint if exists account_access_events_action_check;
alter table public.account_access_events
  add constraint account_access_events_action_check check (action in (
    'onboard','switch','provider_approved','provider_revoked','supporter_invited','supporter_accepted','supporter_revoked',
    'safety_card_shared','safety_card_withdrawn'
  ));

-- 2) Table + revoke-state columns, whichever creation path ran before.
create table if not exists public.shonket_supporter_safety_cards (
  connection_id uuid primary key references public.supporter_connections(id) on delete cascade,
  plan jsonb not null,
  shared_at timestamptz not null default clock_timestamp()
);
alter table public.shonket_supporter_safety_cards
  add column if not exists shared_at timestamptz not null default clock_timestamp(),
  add column if not exists revoked_at timestamptz,
  add column if not exists updated_at timestamptz not null default clock_timestamp();
alter table public.shonket_supporter_safety_cards enable row level security;
revoke all on table public.shonket_supporter_safety_cards from public, anon, authenticated, service_role;

-- 3) List: intended supporter sees the card, mother sees her own shares.
-- display_name is coalesced so a nameless profile cannot break the DTO.
create or replace function public.prohor_shonket_safety_cards() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  active_role text := public.prohor_account_access()->>'activeRole';
  as_mother boolean;
  as_supporter boolean;
begin
  as_mother := active_role is distinct from 'supporter' and exists (
    select 1 from public.account_role_memberships
    where user_id=actor and role='mother' and status='approved');
  as_supporter := active_role is distinct from 'mother' and exists (
    select 1 from public.account_role_memberships
    where user_id=actor and role='supporter' and status='approved');
  if not (as_mother or as_supporter) then
    raise exception using errcode='42501', message='Access denied';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'connectionId',c.id,'motherName',coalesce(p.display_name,''),'expiresAt',c.expires_at,'plan',s.plan
    ) order by s.shared_at desc), '[]'::jsonb)
    from public.shonket_supporter_safety_cards s join public.supporter_connections c on c.id=s.connection_id
      join public.profiles p on p.user_id=c.mother_id
    where s.revoked_at is null
      and c.accepted_at is not null and c.revoked_at is null and c.expires_at>clock_timestamp()
      and 'emergency_contact'=any(c.scopes)
      and ((as_mother and c.mother_id=actor) or (as_supporter and c.supporter_id=actor))
  );
end;
$$;

-- 4) Share / stop-share: approved mother membership (not only the active
-- workspace role), same validation and audit events as before.
create or replace function public.prohor_shonket_share_safety_card(p_connection uuid, p_plan jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare supporter uuid;
begin
  perform public.prohor_account_access();
  if not exists (select 1 from public.account_role_memberships
      where user_id=auth.uid() and role='mother' and status='approved') then
    raise exception using errcode='42501', message='Access denied';
  end if;
  select supporter_id into supporter from public.supporter_connections
    where id=p_connection and mother_id=auth.uid() and 'emergency_contact'=any(scopes)
      and accepted_at is not null and (p_plan is null or (revoked_at is null and expires_at>clock_timestamp()))
    for share;
  if not found then raise exception using errcode='42501', message='Access denied'; end if;
  if p_plan is null then
    update public.shonket_supporter_safety_cards
      set revoked_at=clock_timestamp(), updated_at=clock_timestamp(),
          plan='{"facility":"","contacts":[]}'::jsonb
      where connection_id=p_connection and revoked_at is null;
    if found then
      insert into public.account_access_events(actor_id,subject_id,action,resource_id)
        values(auth.uid(),supporter,'safety_card_withdrawn',p_connection);
    end if;
    return;
  end if;
  if jsonb_typeof(p_plan) is distinct from 'object' or exists (
    select 1 from jsonb_object_keys(p_plan) k where k not in ('facility','contacts')
  ) or jsonb_typeof(p_plan->'facility') is distinct from 'string'
    or char_length(p_plan->>'facility')>120
    or jsonb_typeof(p_plan->'contacts') is distinct from 'array'
  then raise exception using errcode='22023', message='Invalid card'; end if;
  if jsonb_array_length(p_plan->'contacts')>4
    or (btrim(p_plan->>'facility')='' and jsonb_array_length(p_plan->'contacts')=0)
    or exists (select 1 from jsonb_array_elements(p_plan->'contacts') x where jsonb_typeof(x) is distinct from 'object')
  then raise exception using errcode='22023', message='Invalid contacts'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_plan->'contacts') x
    where exists (select 1 from jsonb_object_keys(x) k where k not in ('name','phone','kind'))
      or jsonb_typeof(x->'name') is distinct from 'string' or char_length(btrim(x->>'name')) not between 1 and 60
      or jsonb_typeof(x->'phone') is distinct from 'string' or x->>'phone' !~ '^[+]?[0-9]{6,15}$'
      or jsonb_typeof(x->'kind') is distinct from 'string' or x->>'kind' not in ('driver','donor')
  ) then raise exception using errcode='22023', message='Invalid contacts'; end if;

  insert into public.shonket_supporter_safety_cards(connection_id,plan) values(p_connection,p_plan)
  on conflict(connection_id) do update
    set plan=excluded.plan, shared_at=clock_timestamp(),
        revoked_at=null, updated_at=clock_timestamp()
    where public.shonket_supporter_safety_cards.plan is distinct from excluded.plan
       or public.shonket_supporter_safety_cards.revoked_at is not null;
  if found then
    insert into public.account_access_events(actor_id,subject_id,action,resource_id)
      values(auth.uid(),supporter,'safety_card_shared',p_connection);
  end if;
end;
$$;

-- 5) Read-back state for one connection: shared / stopped / never shared.
create or replace function public.prohor_shonket_safety_card_state(p_connection uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare card public.shonket_supporter_safety_cards;
begin
  perform public.prohor_account_access();
  if not exists (select 1 from public.account_role_memberships
      where user_id=auth.uid() and role='mother' and status='approved') then
    raise exception using errcode='42501', message='Access denied';
  end if;
  if not exists (select 1 from public.supporter_connections
      where id=p_connection and mother_id=auth.uid()) then
    raise exception using errcode='42501', message='Access denied';
  end if;
  select * into card from public.shonket_supporter_safety_cards where connection_id=p_connection;
  if not found then return jsonb_build_object('state','never_shared'); end if;
  if card.revoked_at is not null then
    return jsonb_build_object('state','stopped','revokedAt',card.revoked_at);
  end if;
  return jsonb_build_object('state','shared','plan',card.plan,'sharedAt',card.shared_at);
end;
$$;

-- 6) Owner + grants per function (no regprocedure loop that can fail the
-- whole part on an unrelated missing function), then reload PostgREST.
alter function public.prohor_shonket_safety_cards() owner to postgres;
alter function public.prohor_shonket_share_safety_card(uuid,jsonb) owner to postgres;
alter function public.prohor_shonket_safety_card_state(uuid) owner to postgres;
revoke all on function public.prohor_shonket_safety_cards(),
  public.prohor_shonket_share_safety_card(uuid,jsonb),
  public.prohor_shonket_safety_card_state(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.prohor_shonket_safety_cards(),
  public.prohor_shonket_share_safety_card(uuid,jsonb),
  public.prohor_shonket_safety_card_state(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
