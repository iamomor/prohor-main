begin;

-- A single consented phone connection per mother. Secrets are stored only as SHA-256 digests.
create table public.jibonrekha_phone_links (
    owner_user_id uuid primary key references public.profiles(user_id) on delete cascade,
    ticket_hash text unique check (ticket_hash ~ '^[0-9a-f]{64}$'),
    ticket_expires_at timestamptz,
    token_hash text unique check (token_hash ~ '^[0-9a-f]{64}$'),
    token_expires_at timestamptz
);
alter table public.jibonrekha_phone_links enable row level security;
revoke all on public.jibonrekha_phone_links from public, anon, authenticated, service_role;

-- Separate provenance from manual and Google values. One aggregate for each owner/day.
create table public.jibonrekha_phone_steps (
    owner_user_id uuid not null references public.profiles(user_id) on delete cascade,
    local_date date not null,
    steps integer not null check (steps between 0 and 200000),
    origin_package text check (length(origin_package) between 3 and 200 and origin_package ~ '^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$'),
    read_at timestamptz not null,
    received_at timestamptz not null default now(),
    revision integer not null default 1,
    primary key (owner_user_id, local_date)
);
alter table public.jibonrekha_phone_steps enable row level security;
revoke all on public.jibonrekha_phone_steps from public, anon, authenticated, service_role;
grant select on public.jibonrekha_phone_steps to authenticated;
create policy jibonrekha_phone_steps_owner on public.jibonrekha_phone_steps for select to authenticated
using (owner_user_id = (select auth.uid()) and (select public.mvp_private_is_mother()));

-- Native ingestion has no browser JWT. Apply the private-record membership gate to the
-- resolved owner before honoring a ticket or accepting a batch.
create function public.jr_phone_mother(p_owner uuid) returns boolean
language sql stable set search_path = '' as $$
    select exists (
        select from public.profiles p
        join public.account_role_memberships m on m.user_id = p.user_id and m.role = 'mother'
        join auth.users u on u.id = p.user_id
        where p.user_id = p_owner and p.role = 'mother' and m.status = 'approved'
            and u.email is not null and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
    );
$$;
revoke all on function public.jr_phone_mother(uuid) from public, anon, authenticated, service_role;

create function public.jr_phone_prepare(p_ticket text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    insert into public.jibonrekha_phone_links(owner_user_id,ticket_hash,ticket_expires_at)
        values (me,p_ticket,now() + interval '5 minutes')
    on conflict (owner_user_id) do update set ticket_hash = excluded.ticket_hash, ticket_expires_at = excluded.ticket_expires_at;
end $$;

create function public.jr_phone_redeem(p_ticket text,p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
    update public.jibonrekha_phone_links set ticket_hash = null, ticket_expires_at = null,
        token_hash = p_token, token_expires_at = now() + interval '30 days'
    where ticket_hash = p_ticket and ticket_expires_at > now() and public.jr_phone_mother(owner_user_id);
    return found;
end $$;

create function public.jr_phone_revoke(p_delete boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    delete from public.jibonrekha_phone_links where owner_user_id = me;
    if p_delete then delete from public.jibonrekha_phone_steps where owner_user_id = me; end if;
end $$;

create function public.jr_phone_stop(p_token text) returns void
language sql security definer set search_path = '' as $$
    update public.jibonrekha_phone_links set token_hash = null, token_expires_at = null where token_hash = p_token;
$$;

create function public.jr_phone_import(p_token text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid;
    changed integer;
    today date := (now() at time zone 'Asia/Dhaka')::date;
begin
    -- The row lock orders imports, relinking, revocation and deletion.
    select owner_user_id into me from public.jibonrekha_phone_links
        where token_hash = p_token and token_expires_at > now() for update;
    if me is null or not public.jr_phone_mother(me) then
        return null;
    end if;
    if jsonb_typeof(p_rows) is distinct from 'array' then
        raise exception 'invalid phone sample batch' using errcode = '22023';
    end if;
    if jsonb_array_length(p_rows) > 7 then
        raise exception 'invalid phone sample batch' using errcode = '22023';
    end if;
    if exists(select from jsonb_to_recordset(p_rows) as x(local_date date, steps integer, origin_package text, read_at timestamptz)
            where local_date is null or local_date not between today - 6 and today or steps is null
               or read_at is null or read_at > now() + interval '5 minutes'
               or (read_at at time zone 'Asia/Dhaka')::date < local_date) then
        raise exception 'invalid phone sample date' using errcode = '22023';
    end if;
    insert into public.jibonrekha_phone_steps as current(owner_user_id,local_date,steps,origin_package,read_at)
    select me,local_date,steps,origin_package,read_at
        from jsonb_to_recordset(p_rows) as x(local_date date, steps integer, origin_package text, read_at timestamptz)
    on conflict(owner_user_id,local_date) do update
        set steps=excluded.steps, origin_package=excluded.origin_package, read_at=excluded.read_at,
            received_at=case when (current.steps,current.origin_package) is distinct from (excluded.steps,excluded.origin_package) then now() else current.received_at end,
            revision=current.revision+case when (current.steps,current.origin_package) is distinct from (excluded.steps,excluded.origin_package) then 1 else 0 end
        where current.read_at < excluded.read_at;
    get diagnostics changed = row_count;
    return jsonb_build_object('status','accepted','processed',changed);
end $$;

revoke all on function public.jr_phone_prepare(text), public.jr_phone_revoke(boolean),
    public.jr_phone_redeem(text,text), public.jr_phone_stop(text), public.jr_phone_import(text,jsonb) from public, anon, authenticated;
grant execute on function public.jr_phone_prepare(text), public.jr_phone_revoke(boolean) to authenticated;
grant execute on function public.jr_phone_redeem(text,text), public.jr_phone_stop(text), public.jr_phone_import(text,jsonb) to service_role;
commit;
