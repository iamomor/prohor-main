-- Poth demo/sample plan marker (round 3).
-- Older demo-seeded Poth plans carry demo text / seeded questions but no
-- marker, so their checklist ticks, bag and roles could look like the
-- mother's own completed preparation. Tag those existing rows once; the
-- app then shows them as sample until she confirms or removes them.
-- Idempotent: rows already confirmed as her own are never touched.
begin;

update public.account_module_drafts
set payload = payload || '{"demoSample": true}'::jsonb
where module = 'poth'
  and coalesce(payload->>'demoSampleConfirmed', 'false') <> 'true'
  and coalesce(payload->>'demoSample', 'false') <> 'true'
  and (
    coalesce(payload->>'transport', '') ~* '^\s*(ডেমো|demo)\b'
    or coalesce(payload->>'donor', '') ~* '^\s*(ডেমো|demo)\b'
    or payload->'questions' @> '["সাক্ষাতে কী কী কাগজ নিয়ে আসব?"]'::jsonb
    or payload->'questions' @> '["লিখিত ব্যাখ্যা ও বাড়তি সময় পাওয়া যাবে কি?"]'::jsonb
    or exists (
      select 1 from jsonb_array_elements_text(coalesce(payload->'nightNotes', '[]'::jsonb)) as note
      where note ~* '^\s*(ডেমো|demo)\b'
    )
  );

commit;
