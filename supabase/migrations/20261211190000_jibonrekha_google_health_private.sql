begin;

create table public.jibonrekha_google_health_connections (
    owner_id uuid primary key references public.profiles(user_id) on delete cascade,
    refresh_token_ciphertext text not null,
    granted_scopes text[] not null,
    connected_at timestamptz not null default now(),
    last_sync_at timestamptz
);

create table public.jibonrekha_google_health_oauth_transactions (
    state_hash text primary key,
    owner_id uuid not null references public.profiles(user_id) on delete cascade,
    session_id uuid not null,
    verifier_ciphertext text not null,
    expires_at timestamptz not null
);

alter table public.jibonrekha_google_health_connections enable row level security;
alter table public.jibonrekha_google_health_connections force row level security;
alter table public.jibonrekha_google_health_oauth_transactions enable row level security;
alter table public.jibonrekha_google_health_oauth_transactions force row level security;

revoke all on public.jibonrekha_google_health_connections from public, anon, authenticated;
revoke all on public.jibonrekha_google_health_oauth_transactions from public, anon, authenticated;
grant select, insert, update, delete on public.jibonrekha_google_health_connections to service_role;
grant select, insert, delete on public.jibonrekha_google_health_oauth_transactions to service_role;

create index jibonrekha_google_health_oauth_expiry
    on public.jibonrekha_google_health_oauth_transactions (expires_at);

commit;
