begin;
-- Fix own-measurement delete RPC (20261225030000):
-- 1) bujhi_field_decisions.field_id is uuid, but the RPC took text, so
--    field_id = p_field_id raised 42883 (uuid = text) at runtime.
-- 2) The decision row references the health observation (FK, no cascade),
--    so deleting the observation first raised 23503. Delete the decision
--    (and any own legacy document-review row) before the observation.
drop function if exists public.prohor_delete_bujhi_measurement(uuid, text);

create function public.prohor_delete_bujhi_measurement(
  p_review_id uuid, p_field_id uuid
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  item public.bujhi_field_decisions;
begin
  if me is null or not public.mvp_private_is_mother() then
    raise exception using errcode = '42501', message = 'Not permitted';
  end if;
  select * into item from public.bujhi_field_decisions
    where review_id = p_review_id and field_id = p_field_id and owner_user_id = me
    for update;
  if not found then return false; end if;
  delete from public.bujhi_field_decisions
    where review_id = p_review_id and field_id = p_field_id and owner_user_id = me;
  if item.observation_id is not null then
    delete from public.bujhi_document_reviews
      where observation_id = item.observation_id and owner_user_id = me;
    delete from public.health_observations
      where id = item.observation_id and owner_user_id = me;
  end if;
  return true;
end;
$$;
revoke all on function public.prohor_delete_bujhi_measurement(uuid, uuid) from public, anon;
grant execute on function public.prohor_delete_bujhi_measurement(uuid, uuid) to authenticated;

commit;
