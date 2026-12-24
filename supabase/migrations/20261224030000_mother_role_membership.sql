-- Multi-role mothers: private-record access follows the approved mother
-- membership, not the currently active workspace role.
--
-- public.mvp_private_is_mother() (20261118050000) also required
-- profiles.role = 'mother' — the active role — so a mother who also holds an
-- approved provider/supporter membership was locked out of her own diary,
-- check-ins, water, habits and other private records whenever her active
-- role was not "mother", even though the API layer now accepts her. This
-- replaces only that active-role condition: an approved mother membership
-- plus a confirmed, non-anonymous email is still required, and every policy
-- that calls the helper keeps its owner check. Function attributes
-- (language sql, stable, security definer, empty search_path, owner, grants)
-- are preserved exactly.
begin;

create or replace function public.mvp_private_is_mother() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles p join public.account_role_memberships m
    on m.user_id=p.user_id and m.role='mother' join auth.users u on u.id=p.user_id
    where p.user_id=auth.uid() and m.status='approved' and u.email is not null
      and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false));
$$;
alter function public.mvp_private_is_mother() owner to postgres;
revoke all on function public.mvp_private_is_mother() from public,anon,authenticated,service_role;
grant execute on function public.mvp_private_is_mother() to authenticated;

-- Her own currently-active consent grants for GET /api/consents, so sharing
-- state survives a page reload instead of showing only this visit's shares.
-- Owner is derived from auth.uid() (never a caller parameter), the same
-- approved-mother gate as every private record applies, and only unrevoked
-- grants inside their start/expiry window are returned, newest first.
-- Returns the existing consent DTO shape used by create/revoke.
create function public.mvp_care_list_consents()
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); result jsonb;
begin
  if actor_id is null or not public.mvp_private_is_mother() then
    raise exception using errcode='42501',message='Access denied';
  end if;
  select coalesce(jsonb_agg(prohor_care.consent_dto(g) order by g.created_at desc, g.id desc),'[]'::jsonb)
    into result
    from (
      select c.* from prohor_care.consent_grants c
      where c.owner_user_id=actor_id
        and c.revoked_at is null
        and c.starts_at<=clock_timestamp()
        and c.expires_at>clock_timestamp()
      order by c.created_at desc, c.id desc
      limit 100
    ) g;
  return result;
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;
alter function public.mvp_care_list_consents() owner to postgres;
revoke all on function public.mvp_care_list_consents() from public,anon,authenticated,service_role;
grant execute on function public.mvp_care_list_consents() to authenticated;

-- Care operations: prohor_care.actor('mother') likewise followed the active
-- role, so consent create/revoke and care-recipients still 403'd for a
-- multi-role mother. For required_role='mother' an approved mother
-- membership now suffices; every other required role keeps the exact
-- previous active-role behaviour. Attributes preserved from 20261118030000
-- (plpgsql, empty search_path; internal helper, not externally callable).
create or replace function prohor_care.actor(required_role text default null)
returns uuid language plpgsql set search_path='' as $$
declare actor_id uuid := auth.uid();
begin
  perform 1 from public.profiles p join auth.users u on u.id=p.user_id
    where p.user_id=actor_id
      and (required_role is null
        or (required_role='mother' and exists(
          select 1 from public.account_role_memberships m
          where m.user_id=p.user_id and m.role='mother' and m.status='approved'))
        or (required_role<>'mother' and p.role=required_role))
      and p.role in ('mother','provider','supporter','member')
      and u.email is not null
      and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
    for share of p,u;
  if not found then raise exception using errcode='42501',message='Access denied'; end if;
  return actor_id;
end;
$$;
revoke all on function prohor_care.actor(text) from public,anon,authenticated,service_role;


notify pgrst,'reload schema';
commit;
