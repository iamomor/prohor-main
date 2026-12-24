-- Jibonrekha QA fixes (server slice). Two changes only:
-- 1. C1: a planned (future) visit may be saved, up to one year ahead. The
--    jr_save body is patched in place with the same pg_get_functiondef
--    technique as 20261119040000/20261120000000, so every other branch stays
--    byte-identical to whatever is live. Until this migration is applied the
--    client keeps visit dates capped at today, so nothing depends on it.
-- 2. M22: owner delete for one maternal/baby observation via RPC, cleaning
--    correction rows that reference it. No direct table DELETE grant is
--    added (M30 grant revocation is a separate, coordinated change).
begin;

do $$
declare
  fn regprocedure := 'public.jr_save(text,jsonb,uuid)'::regprocedure;
  def text := pg_get_functiondef(fn);
  old_visit constant text :=
    'if observed is null or observed > now() or not isfinite(observed) or subject not in (''mother'',''baby'') then raise exception ''invalid visit''';
  new_visit constant text :=
    'if observed is null or observed > now() + interval ''1 year'' or not isfinite(observed) or subject not in (''mother'',''baby'') then raise exception ''invalid visit''';
begin
  if position(new_visit in def) > 0 then
    return; -- already applied
  end if;
  if position(old_visit in def) = 0 then
    raise exception 'jr_save visit branch not found; refusing to guess';
  end if;
  execute replace(def, old_visit, new_visit);
  if position(new_visit in pg_get_functiondef(fn)) = 0 then
    raise exception 'jr_save visit allowance was not applied';
  end if;
end;
$$;

-- Delete one own observation. Correction rows referencing it (as the old or
-- the corrected value) are removed in the same transaction so no chain
-- dangles; deleting a corrected value therefore makes the original active
-- again, which is the honest undo of that correction. A row still linked
-- from a Bujhi report decision or a care consent grant refuses with PT409
-- instead of breaking that link; delete it from there instead.
create or replace function public.jr_delete_observation(p_subject text, p_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  removed integer;
begin
  if me is null or not public.mvp_private_is_mother() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_subject not in ('mother', 'baby') or p_id is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;
  delete from public.jr_observation_corrections
    where owner_user_id = me and subject = p_subject
      and (old_observation_id = p_id or new_observation_id = p_id);
  begin
    if p_subject = 'mother' then
      delete from public.health_observations where id = p_id and owner_user_id = me;
    else
      delete from public.baby_observations where id = p_id and owner_user_id = me;
    end if;
  exception when foreign_key_violation then
    raise exception 'record is linked to a report or shared record' using errcode = 'PT409';
  end;
  get diagnostics removed = row_count;
  return removed > 0;
end;
$$;
revoke all on function public.jr_delete_observation(text, uuid) from public, anon;
grant execute on function public.jr_delete_observation(text, uuid) to authenticated;

commit;
