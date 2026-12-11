begin;
-- Additive: per-connection retry state for background synchronization.
-- Counts and times only; no provider responses or health values are stored here.
alter table public.jibonrekha_google_health_connections
    add column failure_count integer not null default 0 check (failure_count between 0 and 1000),
    add column retry_not_before timestamptz,
    add column last_failure_reason text check (last_failure_reason in ('rate_limited', 'failed'));
-- The scheduler picks the oldest due connections first.
create index jibonrekha_google_health_connections_due_idx
    on public.jibonrekha_google_health_connections (last_sync_at nulls first)
    where identity_verified_at is not null;
commit;
