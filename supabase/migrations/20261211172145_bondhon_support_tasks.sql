-- Bondhon support tasks: practical help a mother asks of a supporter she already connected.
-- Additive only. Like supporter_connections, the table is closed to every client role;
-- all access goes through the security-definer functions below, which re-check the
-- connection (accepted, not revoked, not expired, care_coordination scope) on every call,
-- so revocation or expiry cuts off a supporter's access to tasks immediately.
-- Rollback: drop the four functions, then drop table public.supporter_tasks.
begin;

create table public.supporter_tasks (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.supporter_connections(id) on delete cascade,
  mother_id uuid not null references public.profiles(user_id) on delete cascade,
  supporter_id uuid not null references public.profiles(user_id) on delete cascade,
  kind text not null check (kind in ('transport','hospital_bag','appointment_logistics','daily_help','review_plan_item')),
  note text check (note is null or char_length(note) between 1 and 300),
  status text not null default 'assigned' check (status in ('assigned','acknowledged','completed','cancelled')),
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz, completed_at timestamptz, cancelled_at timestamptz,
  check (mother_id <> supporter_id),
  check ((status = 'completed') = (completed_at is not null)),
  check ((status = 'cancelled') = (cancelled_at is not null))
);
create index supporter_tasks_connection on public.supporter_tasks(connection_id, created_at desc);
create index supporter_tasks_mother on public.supporter_tasks(mother_id, created_at desc);
create index supporter_tasks_supporter on public.supporter_tasks(supporter_id, created_at desc);

alter table public.supporter_tasks enable row level security;
alter table public.supporter_tasks force row level security;
revoke all on public.supporter_tasks from public, anon, authenticated, service_role;

-- True when the connection lets the mother ask this supporter for practical help right now.
create function public.prohor_support_connection_active(c public.supporter_connections) returns boolean
language sql stable set search_path = '' as $$
  select c.accepted_at is not null and c.revoked_at is null and c.expires_at > clock_timestamp()
    and 'care_coordination' = any(c.scopes)
    and exists(select 1 from public.account_role_memberships where user_id = c.mother_id and role = 'mother' and status = 'approved')
    and exists(select 1 from public.account_role_memberships where user_id = c.supporter_id and role = 'supporter' and status = 'approved');
$$;

create function public.prohor_assign_support_task(p_connection uuid, p_kind text, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); c public.supporter_connections; task_id uuid; clean_note text := nullif(btrim(p_note), '');
begin
  perform public.prohor_account_access();
  select * into c from public.supporter_connections where id = p_connection and mother_id = actor for update;
  if c.id is null or not public.prohor_support_connection_active(c) then
    raise exception 'Connection unavailable' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('transport','hospital_bag','appointment_logistics','daily_help','review_plan_item')
    or char_length(coalesce(clean_note, '')) > 300 then
    raise exception 'Invalid task' using errcode = '22023'; end if;
  if (select count(*) from public.supporter_tasks where connection_id = c.id and status in ('assigned','acknowledged')) >= 30 then
    raise exception 'Too many open tasks' using errcode = '22023'; end if;
  insert into public.supporter_tasks(connection_id, mother_id, supporter_id, kind, note)
    values (c.id, c.mother_id, c.supporter_id, p_kind, clean_note) returning id into task_id;
  return task_id;
end;
$$;

-- The mother sees every task she created; a supporter sees tasks only while the connection is active.
create function public.prohor_support_tasks() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  perform public.prohor_account_access();
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'connectionId', t.connection_id, 'kind', t.kind, 'note', t.note,
      'status', t.status, 'createdAt', t.created_at, 'acknowledgedAt', t.acknowledged_at, 'completedAt', t.completed_at,
      'cancelledAt', t.cancelled_at, 'mine', t.mother_id = actor, 'connectionActive', public.prohor_support_connection_active(c))
      order by t.created_at desc)
    from public.supporter_tasks t join public.supporter_connections c on c.id = t.connection_id
    where (t.mother_id = actor and exists(select 1 from public.account_role_memberships where user_id = actor and role = 'mother' and status = 'approved'))
       or (t.supporter_id = actor and public.prohor_support_connection_active(c))), '[]'::jsonb);
end;
$$;

-- acknowledge / complete: the supporter, on an active connection. cancel: the mother, before completion.
create function public.prohor_update_support_task(p_id uuid, p_action text) returns text
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); t public.supporter_tasks; c public.supporter_connections;
begin
  perform public.prohor_account_access();
  select * into t from public.supporter_tasks where id = p_id and (mother_id = actor or supporter_id = actor) for update;
  if t.id is null then raise exception 'Task unavailable' using errcode = 'P0002'; end if;
  select * into c from public.supporter_connections where id = t.connection_id;
  if p_action in ('acknowledge', 'complete') then
    if t.supporter_id <> actor or not public.prohor_support_connection_active(c) then
      raise exception 'Task unavailable' using errcode = '42501'; end if;
    if p_action = 'acknowledge' and t.status = 'assigned' then
      update public.supporter_tasks set status = 'acknowledged', acknowledged_at = clock_timestamp() where id = t.id;
      return 'acknowledged';
    elsif p_action = 'complete' and t.status in ('assigned', 'acknowledged') then
      update public.supporter_tasks set status = 'completed', completed_at = clock_timestamp(),
        acknowledged_at = coalesce(acknowledged_at, clock_timestamp()) where id = t.id;
      return 'completed';
    end if;
  elsif p_action = 'cancel' then
    if t.mother_id <> actor then raise exception 'Task unavailable' using errcode = '42501'; end if;
    if t.status in ('assigned', 'acknowledged') then
      update public.supporter_tasks set status = 'cancelled', cancelled_at = clock_timestamp() where id = t.id;
      return 'cancelled';
    end if;
  else
    raise exception 'Invalid action' using errcode = '22023';
  end if;
  raise exception 'Task already %', t.status using errcode = 'PT409';
end;
$$;

do $$ declare fn record; begin
  for fn in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('prohor_support_connection_active', 'prohor_assign_support_task', 'prohor_support_tasks', 'prohor_update_support_task') loop
    execute format('alter function %s owner to postgres', fn.signature);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn.signature);
  end loop;
end $$;
grant execute on function public.prohor_assign_support_task(uuid, text, text), public.prohor_support_tasks(),
  public.prohor_update_support_task(uuid, text) to authenticated;
commit;
