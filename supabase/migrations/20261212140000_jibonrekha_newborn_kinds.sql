-- Jibonrekha newborn records: allow baby-only observation kinds in the existing baby_observations table.
-- Additive: replaces only the validator. Every kind accepted before is still accepted with the same rule,
-- and no new kind is allowed for the mother (so a mother's or wearable value can never be saved as one of these).
-- Values are what the mother entered; no clinical range, score or schedule lives here.
-- Rollback: re-create mvp_draft_valid_measurement from 20261118020000_private_records.sql
-- (only possible while no rows use the new kinds; delete or keep those rows first).
create or replace function public.mvp_draft_valid_measurement(kind text, value text, unit text, subject text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(subject in ('mother', 'baby') and case
    when kind = 'note' then unit is null and char_length(btrim(value)) between 1 and 2000
    -- Baby-only text records: a vaccine dose or a missed dose as written on her card, or a milestone she noticed.
    when kind in ('vaccine_dose', 'vaccine_missed', 'milestone') then subject = 'baby' and unit is null and char_length(btrim(value)) between 1 and 200
    else value ~ '^-?[0-9]{1,9}(\.[0-9]{1,6})?$' and case
      when kind = 'weight' then unit in ('kg', 'g')
      when kind = 'temperature' then unit in ('Cel', '[degF]')
      when kind in ('systolic_blood_pressure', 'diastolic_blood_pressure') then subject = 'mother' and unit = 'mm[Hg]'
      when kind = 'hemoglobin' then subject = 'mother' and unit = 'g/dL'
      when kind = 'glucose' then subject = 'mother' and unit in ('mg/dL', 'mmol/L')
      when kind = 'fetal_heart_rate' then subject = 'baby' and unit = '/min'
      -- Baby-only numbers. Growth is entered from a clinic measurement; feeding, sleep and diapers from her own log.
      when kind in ('length', 'head_circumference') then subject = 'baby' and unit = 'cm' and value !~ '^-' and value !~ '^0+(\.0+)?$'
      when kind = 'feeding' then subject = 'baby' and unit in ('min', 'mL') and value !~ '^-' and value !~ '^0+(\.0+)?$'
      when kind = 'sleep' then subject = 'baby' and unit = 'min' and value !~ '^-' and value !~ '^0+(\.0+)?$'
      when kind in ('diaper_wet', 'diaper_dirty') then subject = 'baby' and unit = '{count}' and value !~ '^-' and value !~ '^0+(\.0+)?$' and value !~ '\.'
      else false end
    end, false);
$$;
revoke all on function public.mvp_draft_valid_measurement(text,text,text,text) from public, anon;
grant execute on function public.mvp_draft_valid_measurement(text,text,text,text) to authenticated, service_role;
