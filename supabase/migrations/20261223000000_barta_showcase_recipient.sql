-- Reuse the mother's approved demo directory and the normal consent transaction.
create or replace function public.mvp_barta_doctors()
returns jsonb language sql security definer set search_path='' as $$
  select coalesce(jsonb_agg(person || '{"canReceiveRecords":true}'::jsonb), '[]'::jsonb)
  from jsonb_array_elements(public.mvp_care_recipients()) person
  where exists (
    select 1 from public.provider_applications a
    join auth.users u on u.id=a.user_id
    where u.email='showcase26.provider@prohor.demo' and u.email_confirmed_at is not null
      and a.user_id=(person->>'id')::uuid and a.status='approved'
      and a.mode='simulated' and 'doctor'=any(a.kinds)
  );
$$;

create or replace function public.mvp_barta_doctor_consult(p_payload jsonb, p_idempotency_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid := prohor_care.actor('mother');
  doctor_id uuid := (p_payload->>'recipientUserId')::uuid;
begin
  if p_payload #> '{coordination,records}' is distinct from '[]'::jsonb
    or p_payload->'consentGrantIds' is distinct from '[]'::jsonb then
    raise exception using errcode='22023', message='Message only';
  end if;
  perform 1 from public.provider_applications a
    join prohor_care.provider_approvals p on p.user_id=a.user_id
    join public.account_role_memberships m on m.user_id=a.user_id and m.role='provider'
    join auth.users u on u.id=a.user_id
    where u.email='showcase26.provider@prohor.demo' and u.email_confirmed_at is not null
      and a.user_id=doctor_id and a.status='approved' and a.mode='simulated'
      and 'doctor'=any(a.kinds) and p.revoked_at is null and p.approved_at<=clock_timestamp()
      and m.status='approved' for share of a,p,m,u;
  if not found then
    raise exception using errcode='42501', message='Doctor unavailable';
  end if;
  return public.mvp_care_create_coordinated_request(p_payload,p_idempotency_key);
end;
$$;

revoke all on function public.mvp_barta_doctors(), public.mvp_barta_doctor_consult(jsonb,uuid)
  from public, anon, service_role;
grant execute on function public.mvp_barta_doctors(), public.mvp_barta_doctor_consult(jsonb,uuid)
  to authenticated;
