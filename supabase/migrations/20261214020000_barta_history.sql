begin;
create table public.barta_history (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  conversation_id uuid not null,
  question text not null check (length(question) between 1 and 1200),
  language text not null check (language in ('bn','en')),
  result jsonb not null check (jsonb_typeof(result) = 'object' and octet_length(result::text) <= 200000),
  created_at timestamptz not null default now(),
  primary key (user_id,id)
);
alter table public.barta_history enable row level security;
alter table public.barta_history force row level security;
revoke all on public.barta_history from public,anon;
grant select,insert on public.barta_history to authenticated;
create policy own_barta_history_read on public.barta_history for select to authenticated using (user_id=(select auth.uid()));
create policy own_barta_history_insert on public.barta_history for insert to authenticated with check (user_id=(select auth.uid()));
create index barta_history_owner_time on public.barta_history(user_id,created_at desc);
commit;
