begin;
-- Additive: a mother's own daily tracking for measurements that Jibonrekha's shared
-- maternal-record table does not accept (sleep, steps, active minutes, a spot pulse).
-- One row per owner, local date and metric, so each field saves independently and a
-- missing row means "not recorded" (never zero). Google Health imports stay in their
-- own encrypted table; nothing here is written by the sync.
create table public.jibonrekha_daily_entries (
    owner_user_id uuid not null references public.profiles(user_id) on delete cascade,
    local_date date not null,
    metric text not null check (metric in ('sleep_minutes', 'steps', 'active_minutes', 'pulse_bpm')),
    value numeric not null check (
        (metric = 'sleep_minutes' and value between 0 and 1440) or
        (metric = 'steps' and value between 0 and 200000 and value = trunc(value)) or
        (metric = 'active_minutes' and value between 0 and 1440 and value = trunc(value)) or
        (metric = 'pulse_bpm' and value between 30 and 250 and value = trunc(value))),
    revision integer not null default 1 check (revision >= 1),
    recorded_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (owner_user_id, local_date, metric),
    check (local_date between date '2000-01-01' and date '2100-01-01')
);
alter table public.jibonrekha_daily_entries enable row level security;
alter table public.jibonrekha_daily_entries force row level security;
revoke all on public.jibonrekha_daily_entries from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.jibonrekha_daily_entries to authenticated;
create policy jibonrekha_daily_entries_owner on public.jibonrekha_daily_entries for all to authenticated
    using (owner_user_id = (select auth.uid()) and (select public.mvp_private_is_mother()))
    with check (owner_user_id = (select auth.uid()) and (select public.mvp_private_is_mother()));

-- Saves or clears one field. p_revision is the revision the client last saw (null when it
-- saw no value). A mismatch returns status 'conflict' with the stored row, so a concurrent
-- edit in another tab is never silently overwritten.
create function public.jibonrekha_save_daily_entry(
    p_date date, p_metric text, p_value numeric, p_revision integer
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    me uuid := (select auth.uid());
    current_row public.jibonrekha_daily_entries;
begin
    if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
    select * into current_row from public.jibonrekha_daily_entries
    where owner_user_id = me and local_date = p_date and metric = p_metric for update;
    if (found and current_row.revision is distinct from p_revision) or (not found and p_revision is not null) then
        return jsonb_build_object('status', 'conflict', 'entry', case when found then to_jsonb(current_row) end);
    end if;
    if p_value is null then
        delete from public.jibonrekha_daily_entries where owner_user_id = me and local_date = p_date and metric = p_metric;
        return jsonb_build_object('status', 'saved', 'entry', null);
    end if;
    if found then
        update public.jibonrekha_daily_entries set value = p_value, revision = revision + 1, updated_at = now()
        where owner_user_id = me and local_date = p_date and metric = p_metric returning * into current_row;
    else
        insert into public.jibonrekha_daily_entries(owner_user_id, local_date, metric, value)
        values (me, p_date, p_metric, p_value) returning * into current_row;
    end if;
    return jsonb_build_object('status', 'saved', 'entry', to_jsonb(current_row));
end;
$$;
revoke all on function public.jibonrekha_save_daily_entry(date, text, numeric, integer) from public, anon;
grant execute on function public.jibonrekha_save_daily_entry(date, text, numeric, integer) to authenticated;
commit;
