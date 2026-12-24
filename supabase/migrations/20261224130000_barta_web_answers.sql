-- Answers Barta found on trusted health sites, kept so the same question is not searched again.
-- Holds a general question only: never a user id, and never the mother's own words.
begin;
create table public.barta_web_answers (
  id uuid primary key default gen_random_uuid(),
  language text not null check (language in ('bn','en')),
  question text not null check (length(question) between 1 and 300),
  question_keys text[] not null check (cardinality(question_keys) between 1 and 2),
  claims jsonb not null check (jsonb_typeof(claims) = 'array' and octet_length(claims::text) <= 20000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days',
  withdrawn_at timestamptz
);
create index barta_web_answers_keys on public.barta_web_answers using gin (question_keys);
alter table public.barta_web_answers enable row level security;
alter table public.barta_web_answers force row level security;
revoke all on public.barta_web_answers from public, anon, authenticated;
grant select, insert, update on public.barta_web_answers to service_role;
commit;
