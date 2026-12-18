begin;

alter table public.account_access_events drop constraint account_access_events_action_check;
alter table public.account_access_events add constraint account_access_events_action_check check (action in (
  'onboard','switch','provider_approved','provider_revoked','supporter_invited','supporter_accepted','supporter_revoked',
  'safety_card_shared','safety_card_withdrawn'
));

create table public.shonket_supporter_safety_cards (
  connection_id uuid primary key references public.supporter_connections(id) on delete cascade,
  plan jsonb not null,
  shared_at timestamptz not null default clock_timestamp()
);
alter table public.shonket_supporter_safety_cards enable row level security;
revoke all on table public.shonket_supporter_safety_cards from public, anon, authenticated, service_role;

create function public.prohor_shonket_safety_cards() returns jsonb
language plpgsql security definer set search_path='' as $$
declare active_role text := public.prohor_account_access()->>'activeRole';
begin
  if active_role not in ('mother','supporter') then
    raise exception using errcode='42501', message='Access denied';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'connectionId',c.id,'motherName',p.display_name,'expiresAt',c.expires_at,'plan',s.plan
    ) order by s.shared_at desc), '[]'::jsonb)
    from public.shonket_supporter_safety_cards s join public.supporter_connections c on c.id=s.connection_id
      join public.profiles p on p.user_id=c.mother_id
    where c.accepted_at is not null and c.revoked_at is null and c.expires_at>clock_timestamp()
      and 'emergency_contact'=any(c.scopes)
      and ((active_role='mother' and c.mother_id=auth.uid()) or (active_role='supporter' and c.supporter_id=auth.uid()))
  );
end;
$$;

create function public.prohor_shonket_share_safety_card(p_connection uuid, p_plan jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare supporter uuid;
begin
  if public.prohor_account_access()->>'activeRole' is distinct from 'mother' then
    raise exception using errcode='42501', message='Access denied';
  end if;
  select supporter_id into supporter from public.supporter_connections
    where id=p_connection and mother_id=auth.uid() and 'emergency_contact'=any(scopes)
      and accepted_at is not null and (p_plan is null or (revoked_at is null and expires_at>clock_timestamp()))
    for share;
  if not found then raise exception using errcode='42501', message='Access denied'; end if;
  if p_plan is null then
    delete from public.shonket_supporter_safety_cards where connection_id=p_connection;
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
  on conflict(connection_id) do update set plan=excluded.plan, shared_at=clock_timestamp()
    where public.shonket_supporter_safety_cards.plan is distinct from excluded.plan;
  if found then
    insert into public.account_access_events(actor_id,subject_id,action,resource_id)
      values(auth.uid(),supporter,'safety_card_shared',p_connection);
  end if;
end;
$$;

revoke all on function public.prohor_shonket_safety_cards(), public.prohor_shonket_share_safety_card(uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.prohor_shonket_safety_cards(), public.prohor_shonket_share_safety_card(uuid,jsonb) to authenticated;

commit;
