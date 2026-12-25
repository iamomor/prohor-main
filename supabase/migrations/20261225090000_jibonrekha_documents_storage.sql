-- Jibonrekha round-2 slice B: private document storage for a mother's own
-- reports/documents (রিপোর্ট/ডকুমেন্ট entry in the লিখুন dialog).
--
-- One private bucket, jr-documents. Objects are stored under the owner's
-- user-id folder (<user-id>/<uuid>--<name>.<ext>, built by
-- src/features/jibonrekha/entry-extras.ts documentPath), and every policy
-- below keys on that first path segment equalling auth.uid(), so a mother
-- can list, upload and delete only her own files. No public read, no
-- service-role bypass in app code, no signed URLs are issued by the app.
--
-- Until this migration is applied, /api/jibonrekha/documents answers
-- code:"not-enabled" and the UI says storage is not switched on yet;
-- nothing is kept in localStorage or anywhere else as a fallback.
begin;

-- Guarded so migration-replay test harnesses without the Supabase storage
-- schema (PGlite) skip cleanly; on real Supabase storage.buckets/objects
-- always exist. Verification after applying (expect 1 row, public=false):
--   select id, public, file_size_limit from storage.buckets where id='jr-documents';
do $guard$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage schema absent; jr-documents bucket not created (expected only in test harnesses)';
    return;
  end if;
  execute $mig$

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'jr-documents', 'jr-documents', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists jr_documents_select_own on storage.objects;
create policy jr_documents_select_own on storage.objects
  for select to authenticated
  using (
    bucket_id = 'jr-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists jr_documents_insert_own on storage.objects;
create policy jr_documents_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'jr-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists jr_documents_delete_own on storage.objects;
create policy jr_documents_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'jr-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

  $mig$;
end
$guard$;

commit;
