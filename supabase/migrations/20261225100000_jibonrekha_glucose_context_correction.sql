-- Jibonrekha round 2: glucose measurement context (fasting / after meal /
-- random) is stored in the observation's existing source_note column as a
-- "glucose-context:<value>" marker, so no schema change is needed to save or
-- show it. The one place that would drop it is a correction: jr_save writes
-- 'Corrected by record owner' as the new row's source_note. This migration
-- patches the correction branch in place (same pg_get_functiondef technique
-- as 20261119040000/20261225040000) so a glucose-context marker on the old
-- row is carried to the corrected row; every other source_note keeps the
-- existing 'Corrected by record owner' behaviour byte-for-byte. Until this
-- is applied, saving/showing context still works; only correcting a glucose
-- value loses the marker on the new row (the original row in the version
-- history keeps it).
begin;

do $$
declare
  fn regprocedure := 'public.jr_save(text,jsonb,uuid)'::regprocedure;
  def text := pg_get_functiondef(fn);
  old_mother constant text :=
    'values (me, me, old_mother.pregnancy_id, old_mother.kind, value_text, unit_text, old_mother.observed_at, ''Corrected by record owner'')';
  new_mother constant text :=
    'values (me, me, old_mother.pregnancy_id, old_mother.kind, value_text, unit_text, old_mother.observed_at, case when old_mother.source_note like ''glucose-context:%'' then old_mother.source_note else ''Corrected by record owner'' end)';
  old_baby constant text :=
    'values (me, me, old_baby.baby_id, old_baby.kind, value_text, unit_text, old_baby.observed_at, ''Corrected by record owner'')';
  new_baby constant text :=
    'values (me, me, old_baby.baby_id, old_baby.kind, value_text, unit_text, old_baby.observed_at, case when old_baby.source_note like ''glucose-context:%'' then old_baby.source_note else ''Corrected by record owner'' end)';
begin
  if position(new_mother in def) > 0 and position(new_baby in def) > 0 then
    return; -- already applied
  end if;
  if position(old_mother in def) = 0 or position(old_baby in def) = 0 then
    raise exception 'jr_save correction branch not found; refusing to guess';
  end if;
  execute replace(replace(def, old_mother, new_mother), old_baby, new_baby);
  if position(new_mother in pg_get_functiondef(fn)) = 0
     or position(new_baby in pg_get_functiondef(fn)) = 0 then
    raise exception 'glucose-context correction carry-over was not applied';
  end if;
end;
$$;

commit;
