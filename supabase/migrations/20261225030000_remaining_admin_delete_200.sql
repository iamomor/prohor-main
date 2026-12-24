begin;
-- Remaining hackathon scope: 200% text scale in account preferences,
-- own-note delete, own Bujhi measurement delete. No table/column dropped,
-- no existing policy removed; owner-only deletes mirror existing read rules.

-- 1) Allow textScale "huge" (200%) alongside existing values.
create or replace function public.day2_valid_preferences(value jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    jsonb_typeof(value) = 'object'
    and value ?& array['theme','highContrast','textScale','spaciousLayout',
      'reducedMotion','simplifiedContent','communication','language','textSpacing','readAloud']
    and (value - array['theme','highContrast','textScale','spaciousLayout',
      'reducedMotion','simplifiedContent','communication','language','textSpacing','readAloud']) = '{}'::jsonb
    and value->'theme' in ('"quiet-garden"'::jsonb,'"original-rose"'::jsonb,'"morning-mist"'::jsonb)
    and value->'textScale' in ('"default"'::jsonb,'"large"'::jsonb,'"extra-large"'::jsonb,'"huge"'::jsonb)
    and value->'language' in ('"bn"'::jsonb,'"en"'::jsonb)
    and value->'communication' in ('"text"'::jsonb,'"aac"'::jsonb)
    and value->'textSpacing' in ('"default"'::jsonb,'"increased"'::jsonb)
    and jsonb_typeof(value->'highContrast') = 'boolean'
    and jsonb_typeof(value->'spaciousLayout') = 'boolean'
    and jsonb_typeof(value->'reducedMotion') = 'boolean'
    and jsonb_typeof(value->'simplifiedContent') = 'boolean'
    and jsonb_typeof(value->'readAloud') = 'boolean', false);
$$;

-- 2) Mother may delete her own symptom notes (owner + mother only).
grant delete on public.maternal_symptom_notes to authenticated;
drop policy if exists maternal_symptom_notes_owner_delete on public.maternal_symptom_notes;
create policy maternal_symptom_notes_owner_delete on public.maternal_symptom_notes
  for delete to authenticated
  using (
    owner_user_id = (select auth.uid())
    and (select public.mvp_private_is_mother())
  );

-- 3) Atomic own-measurement delete: the Bujhi field decision and its linked
-- health observation go together, or neither does. Caller must own both.
create or replace function public.prohor_delete_bujhi_measurement(
  p_review_id uuid, p_field_id text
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
  if item.observation_id is not null then
    delete from public.health_observations
      where id = item.observation_id and owner_user_id = me;
  end if;
  delete from public.bujhi_field_decisions
    where review_id = p_review_id and field_id = p_field_id and owner_user_id = me;
  return true;
end;
$$;
revoke all on function public.prohor_delete_bujhi_measurement(uuid, text) from public, anon;
grant execute on function public.prohor_delete_bujhi_measurement(uuid, text) to authenticated;

commit;
