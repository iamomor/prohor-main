-- Bondhon support tasks, step 2: the mother chooses whether the supporter sees her note,
-- and can move an open task to another supporter. Additive: one column with a default,
-- one new function overload, one new function, and a replaced list function with the same signature.
-- Rollback: drop function prohor_reassign_support_task(uuid,uuid), prohor_assign_support_task(uuid,text,text,boolean);
-- restore prohor_support_tasks() from 20261211172145; alter table public.supporter_tasks drop column note_visible.
begin;

alter table public.supporter_tasks add column note_visible boolean not null default true;

create function public.prohor_assign_support_task(p_connection uuid, p_kind text, p_note text, p_note_visible boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare task_id uuid;
begin
  if p_note_visible is null then raise exception 'Invalid task' using errcode = '22023'; end if;
  task_id := public.prohor_assign_support_task(p_connection, p_kind, p_note);
  update public.supporter_tasks set note_visible = p_note_visible where id = task_id;
  return task_id;
end;
$$;

-- The supporter never receives a note the mother kept to herself.
create or replace function public.prohor_support_tasks() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  perform public.prohor_account_access();
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'connectionId', t.connection_id, 'kind', t.kind,
      'note', case when t.mother_id = actor or t.note_visible then t.note end, 'noteVisible', t.note_visible,
      'status', t.status, 'createdAt', t.created_at, 'acknowledgedAt', t.acknowledged_at, 'completedAt', t.completed_at,
      'cancelledAt', t.cancelled_at, 'mine', t.mother_id = actor, 'connectionActive', public.prohor_support_connection_active(c))
      order by t.created_at desc)
    from public.supporter_tasks t join public.supporter_connections c on c.id = t.connection_id
    where (t.mother_id = actor and exists(select 1 from public.account_role_memberships where user_id = actor and role = 'mother' and status = 'approved'))
       or (t.supporter_id = actor and public.prohor_support_connection_active(c))), '[]'::jsonb);
end;
$$;

-- Move an open task to another of her active supporters; it starts again as "asked, not yet seen".
create function public.prohor_reassign_support_task(p_id uuid, p_connection uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); t public.supporter_tasks; c public.supporter_connections;
begin
  perform public.prohor_account_access();
  select * into t from public.supporter_tasks where id = p_id and mother_id = actor for update;
  if t.id is null then raise exception 'Task unavailable' using errcode = 'P0002'; end if;
  select * into c from public.supporter_connections where id = p_connection and mother_id = actor for update;
  if c.id is null or not public.prohor_support_connection_active(c) then
    raise exception 'Connection unavailable' using errcode = '42501'; end if;
  if c.id = t.connection_id then raise exception 'Same supporter' using errcode = '22023'; end if;
  if t.status not in ('assigned', 'acknowledged') then raise exception 'Task already %', t.status using errcode = 'PT409'; end if;
  if (select count(*) from public.supporter_tasks where connection_id = c.id and status in ('assigned','acknowledged')) >= 30 then
    raise exception 'Too many open tasks' using errcode = '22023'; end if;
  update public.supporter_tasks set connection_id = c.id, supporter_id = c.supporter_id, status = 'assigned', acknowledged_at = null where id = t.id;
  return 'assigned';
end;
$$;

do $$ declare fn record; begin
  for fn in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('prohor_assign_support_task', 'prohor_support_tasks', 'prohor_reassign_support_task') loop
    execute format('alter function %s owner to postgres', fn.signature);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn.signature);
  end loop;
end $$;
grant execute on function public.prohor_assign_support_task(uuid, text, text), public.prohor_assign_support_task(uuid, text, text, boolean),
  public.prohor_support_tasks(), public.prohor_reassign_support_task(uuid, uuid) to authenticated;
commit;
