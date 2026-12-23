begin;
-- Shusthota AI consent, persisted per mother so the AI routes can enforce the
-- toggle server-side (toggle OFF blocks Gemini even for a direct request).
-- Until now consent lived only in browser localStorage, so another device or
-- a direct request could still reach Gemini. Every feature defaults OFF,
-- including voice. A missing row also means OFF.
create table public.shusthota_ai_consent (
    user_id uuid primary key references auth.users(id) on delete cascade,
    reflection boolean not null default false,
    finder boolean not null default false,
    outdoor boolean not null default false,
    stage boolean not null default false,
    voice boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- Approved mother membership, regardless of the currently active workspace
-- role. Deliberately NOT public.mvp_private_is_mother(): that helper also
-- requires profiles.role = 'mother' (the active role), which locks out a
-- multi-role mother whose active role is provider/supporter.
create function public.shusthota_has_approved_mother_role() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1
    from public.account_role_memberships m
    join auth.users u on u.id = m.user_id
    where m.user_id = auth.uid()
      and m.role = 'mother'
      and m.status = 'approved'
      and u.email is not null
      and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous, false)
  );
$$;
alter function public.shusthota_has_approved_mother_role() owner to postgres;
revoke all on function public.shusthota_has_approved_mother_role() from public, anon, authenticated, service_role;
grant execute on function public.shusthota_has_approved_mother_role() to authenticated;

create trigger shusthota_ai_consent_touch_updated_at
    before update on public.shusthota_ai_consent
    for each row execute function public.day2_touch_updated_at();

alter table public.shusthota_ai_consent enable row level security;
revoke all on public.shusthota_ai_consent from public, anon, authenticated;
grant select on public.shusthota_ai_consent to authenticated;
grant insert (user_id, reflection, finder, outdoor, stage, voice)
    on public.shusthota_ai_consent to authenticated;
grant update (reflection, finder, outdoor, stage, voice)
    on public.shusthota_ai_consent to authenticated;
grant all on public.shusthota_ai_consent to service_role;

create policy shusthota_ai_consent_owner_read on public.shusthota_ai_consent
    for select to authenticated
    using (
        user_id = (select auth.uid())
        and (select public.shusthota_has_approved_mother_role())
    );
create policy shusthota_ai_consent_owner_create on public.shusthota_ai_consent
    for insert to authenticated
    with check (
        user_id = (select auth.uid())
        and (select public.shusthota_has_approved_mother_role())
    );
create policy shusthota_ai_consent_owner_update on public.shusthota_ai_consent
    for update to authenticated
    using (
        user_id = (select auth.uid())
        and (select public.shusthota_has_approved_mother_role())
    )
    with check (
        user_id = (select auth.uid())
        and (select public.shusthota_has_approved_mother_role())
    );

comment on table public.shusthota_ai_consent is
    'Per-mother Shusthota AI feature consent; checked server-side before any Gemini call. Missing row or false means OFF.';
commit;
