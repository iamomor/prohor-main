begin;

create function prohor_care.provider_can_receive_records(provider_id uuid)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from public.provider_applications a
    where a.user_id=provider_id and a.status='approved' and 'doctor'=any(a.kinds)
  );
$$;
revoke all on function prohor_care.provider_can_receive_records(uuid) from public, anon, authenticated, service_role;

create or replace function prohor_care.provider_dto(r prohor_care.support_requests)
returns jsonb language sql stable set search_path='' as $$
  select prohor_care.provider_summary(r) || jsonb_build_object('consentedRecords',coalesce((
    select jsonb_agg(prohor_care.shared_projection(c) order by c.id)
    from prohor_care.consent_grants c join prohor_care.request_grants l on l.grant_id=c.id
    where l.request_id=r.id and prohor_care.provider_can_receive_records(r.recipient_user_id)
  ),'[]'::jsonb));
$$;

create or replace function public.mvp_care_recipients()
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor('mother'); result jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.user_id,'displayName',p.display_name,'providerMode','simulated',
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

create function prohor_care.require_doctor_for_request_grant()
returns trigger language plpgsql set search_path='' as $$
begin
  if not exists (
    select 1 from prohor_care.support_requests r
    where r.id=new.request_id and prohor_care.provider_can_receive_records(r.recipient_user_id)
  ) then
    raise exception using errcode='42501', message='Recipient cannot receive records';
  end if;
  return new;
end;
$$;
revoke all on function prohor_care.require_doctor_for_request_grant() from public, anon, authenticated, service_role;
create trigger care_request_grant_requires_doctor before insert on prohor_care.request_grants
for each row execute function prohor_care.require_doctor_for_request_grant();

commit;
