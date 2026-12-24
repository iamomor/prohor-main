-- Reconcile mvp_care_list_consents_page: 20261224100000_shusthota_final
-- (total + string cursor, limit<=100) and 20261224110000_bondhon_edges
-- (standalone/requestId labels + phantom exclusion, limit<=200) defined the
-- same function; plain CREATE in the later file fails when both are applied
-- in timestamp order. This create-or-replace keeps both contracts: exact
-- filtered total, string cursor, labels, phantom exclusion, limit 1..200.
begin;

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
          'requestId', active.request_id) as dto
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

notify pgrst, 'reload schema';
commit;
