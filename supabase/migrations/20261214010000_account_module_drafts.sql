begin;
create table public.account_module_drafts (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  module text not null check (module in ('barta','poth','shonket','bujhi')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 60000),
  updated_at timestamptz not null default now(),
  primary key (user_id,module)
);
alter table public.account_module_drafts enable row level security;
alter table public.account_module_drafts force row level security;
revoke all on public.account_module_drafts from anon, public;
grant select, insert, update on public.account_module_drafts to authenticated;
create policy own_module_drafts on public.account_module_drafts
  for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
commit;
