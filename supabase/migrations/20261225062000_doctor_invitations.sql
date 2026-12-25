begin;

create table public.doctor_invitations (
  id uuid primary key,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  created_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > created_at),
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  check (accepted_by is null or (accepted_by <> inviter_id and accepted_at is not null))
);
create index doctor_invitations_owner on public.doctor_invitations(inviter_id, created_at desc, id desc);
create index doctor_invitations_acceptor on public.doctor_invitations(accepted_by);
alter table public.doctor_invitations enable row level security;
revoke all on table public.doctor_invitations from public, anon, authenticated, service_role;

create function prohor_care.invited_doctor_state(p_user uuid) returns text
language sql security definer set search_path='' as $$
  select case when a.status='pending' and m.status='pending' then 'pending'
    when a.status='approved' and m.status='approved' and p.revoked_at is null
      and p.approved_at<=clock_timestamp() then 'verified'
    else 'unavailable' end
  from public.provider_applications a
  join public.account_role_memberships m on m.user_id=a.user_id and m.role='provider'
  join auth.users u on u.id=a.user_id
  left join prohor_care.provider_approvals p on p.user_id=a.user_id
  where a.user_id=p_user and a.mode='simulated' and 'doctor'=any(a.kinds)
    and u.email is not null and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
$$;
revoke all on function prohor_care.invited_doctor_state(uuid) from public, anon, authenticated, service_role;

create function public.prohor_doctor_invitation(p_action text, p_id uuid default null, p_token text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := prohor_care.actor();
  invitation public.doctor_invitations;
  raw_token text;
  moment timestamptz;
  provider_state text;
begin
  if p_action is null or p_action not in ('list','create','accept','revoke','continue')
    or ((p_action in ('create','revoke','continue')) <> (p_id is not null))
    or (p_action='accept' and (p_token is null or length(p_token)<>64 or p_token !~ '^[0-9a-f]+$'))
    or (p_action<>'accept' and p_token is not null) then
    raise exception using errcode='22023', message='Invalid invitation input';
  end if;

  if p_action='accept' then
    provider_state := prohor_care.invited_doctor_state(actor);
    if coalesce(provider_state,'unavailable') not in ('pending','verified') then
      raise exception using errcode='PT403', message='Eligible doctor account required';
    end if;
    select * into invitation from public.doctor_invitations
      where token_hash=sha256(convert_to(p_token,'UTF8')) for update;
    moment := clock_timestamp();
    if not found or invitation.inviter_id=actor or invitation.revoked_at is not null
      or (invitation.accepted_at is null and invitation.expires_at<=moment)
      or (invitation.accepted_at is not null and invitation.accepted_by is distinct from actor)
      or not exists (select 1 from public.account_role_memberships m
        where m.user_id=invitation.inviter_id and m.role='mother' and m.status='approved') then
      raise exception using errcode='PT404', message='Invitation unavailable';
    end if;
    if invitation.accepted_at is null then
      update public.doctor_invitations set accepted_at=moment, accepted_by=actor where id=invitation.id;
    end if;
    return jsonb_build_object('accepted',true, 'verification',provider_state);
  end if;

  if not public.mvp_private_is_mother() then
    raise exception using errcode='42501', message='Mother account required';
  end if;

  if p_action='list' then
    return jsonb_build_object('invitations',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',i.id,'createdAt',i.created_at,'expiresAt',i.expires_at,'acceptedAt',i.accepted_at,
        'status',case when i.revoked_at is not null then 'revoked' when i.accepted_at is not null then 'accepted'
          when i.expires_at<=clock_timestamp() then 'expired' else 'pending' end,
        'name', case when i.revoked_at is null then nullif(btrim(p.display_name),'') end,
        'verification', case when i.revoked_at is null and i.accepted_at is not null
          then coalesce(prohor_care.invited_doctor_state(i.accepted_by),'unavailable') end
      ) order by i.created_at desc,i.id desc)
      from public.doctor_invitations i left join public.profiles p on p.user_id=i.accepted_by
      where i.inviter_id=actor
    ),'[]'::jsonb));
  end if;

  if p_action='create' then
    perform pg_advisory_xact_lock(hashtextextended('doctor-invite:'||actor::text,0));
    moment := clock_timestamp();
    if exists (select 1 from public.doctor_invitations where id=p_id and inviter_id=actor) then
      raise exception using errcode='PT409', message='Invitation already created';
    end if;
    if (select count(*) from public.doctor_invitations
      where inviter_id=actor and created_at>moment-interval '24 hours')>=5 then
      raise exception using errcode='PT429', message='Invitation limit reached';
    end if;
    raw_token := replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','');
    insert into public.doctor_invitations(id,inviter_id,token_hash,created_at,expires_at)
      values(p_id,actor,sha256(convert_to(raw_token,'UTF8')),moment,moment+interval '168 hours')
      on conflict (id) do nothing;
    if not found then raise exception using errcode='PT409', message='Invitation already created'; end if;
    return jsonb_build_object('token',raw_token);
  end if;

  select * into invitation from public.doctor_invitations where id=p_id and inviter_id=actor for update;
  if not found then raise exception using errcode='PT404', message='Invitation unavailable'; end if;
  if p_action='revoke' then
    update public.doctor_invitations set revoked_at=clock_timestamp() where id=p_id and revoked_at is null;
    return jsonb_build_object('revoked',true);
  end if;
  if invitation.revoked_at is not null or invitation.accepted_by is null
    or prohor_care.invited_doctor_state(invitation.accepted_by) is distinct from 'verified'
    or not exists (select 1 from jsonb_array_elements(public.mvp_care_recipients()) person
      where person->>'id'=invitation.accepted_by::text and person->>'canReceiveRecords'='true') then
    raise exception using errcode='PT404', message='Invitation unavailable';
  end if;
  return jsonb_build_object('recipient',invitation.accepted_by);
end;
$$;
alter function public.prohor_doctor_invitation(text,uuid,text) owner to postgres;
revoke all on function public.prohor_doctor_invitation(text,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.prohor_doctor_invitation(text,uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
