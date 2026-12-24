-- Bondhon QA fix round (2026-12-24). NOT YET APPLIED: run only with the
-- owner's approval. Until then the app keeps wizard drafts on the device
-- and the new family-task actions answer "not switched on yet".
-- Additive only.
-- Rollback: drop the new functions; restore the module check constraint
-- without 'bondhon'; drop columns client_key/due_at/priority/archived_at.
begin;

-- 1) Allow the Bondhon wizard draft in the account draft store.
alter table public.account_module_drafts
  drop constraint if exists account_module_drafts_module_check;
alter table public.account_module_drafts
  add constraint account_module_drafts_module_check
  check (module in ('barta','poth','shonket','bujhi','bondhon'));

-- 2) Family tasks: idempotency key, optional due time + priority, archive.
alter table public.supporter_tasks add column if not exists client_key uuid;
alter table public.supporter_tasks add column if not exists due_at timestamptz;
alter table public.supporter_tasks add column if not exists priority text
  check (priority is null or priority in ('normal','urgent'));
alter table public.supporter_tasks add column if not exists archived_at timestamptz;
create unique index if not exists supporter_tasks_client_key
  on public.supporter_tasks(mother_id, client_key) where client_key is not null;

-- Assign with an idempotency key: a retried submit returns the same task.
create function public.prohor_assign_support_task_v2(
  p_connection uuid, p_kind text, p_note text, p_note_visible boolean,
  p_client_key uuid, p_due_at timestamptz, p_priority text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); existing uuid; task_id uuid;
begin
  perform public.prohor_account_access();
  if p_client_key is not null then
    select id into existing from public.supporter_tasks
      where mother_id = actor and client_key = p_client_key;
    if existing is not null then return existing; end if;
  end if;
  if p_priority is not null and p_priority not in ('normal','urgent') then
    raise exception 'Invalid task' using errcode = '22023'; end if;
  if p_due_at is not null and p_due_at < clock_timestamp() - interval '1 day' then
    raise exception 'Invalid task' using errcode = '22023'; end if;
  task_id := public.prohor_assign_support_task(p_connection, p_kind, p_note, coalesce(p_note_visible, true));
  update public.supporter_tasks
    set client_key = p_client_key, due_at = p_due_at, priority = p_priority
    where id = task_id;
  return task_id;
end;
$$;

-- Edit an open task (mother only): kind, note, note visibility, due, priority.
create function public.prohor_edit_support_task(
  p_id uuid, p_kind text, p_note text, p_note_visible boolean,
  p_due_at timestamptz, p_priority text)
returns text language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); t public.supporter_tasks; clean_note text := nullif(btrim(p_note), '');
begin
  perform public.prohor_account_access();
  select * into t from public.supporter_tasks where id = p_id and mother_id = actor for update;
  if t.id is null then raise exception 'Task unavailable' using errcode = 'P0002'; end if;
  if t.status not in ('assigned','acknowledged') then
    raise exception 'Task already %', t.status using errcode = 'PT409'; end if;
  if p_kind not in ('transport','hospital_bag','appointment_logistics','daily_help','review_plan_item')
     or char_length(coalesce(clean_note, '')) > 300
     or (p_priority is not null and p_priority not in ('normal','urgent')) then
    raise exception 'Invalid task' using errcode = '22023'; end if;
  update public.supporter_tasks set kind = p_kind, note = clean_note,
    note_visible = coalesce(p_note_visible, true), due_at = p_due_at, priority = p_priority
    where id = t.id;
  return t.status;
end;
$$;

-- Undo a cancellation (mother only): back to "asked, not yet seen".
create function public.prohor_restore_support_task(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); t public.supporter_tasks; c public.supporter_connections;
begin
  perform public.prohor_account_access();
  select * into t from public.supporter_tasks where id = p_id and mother_id = actor for update;
  if t.id is null then raise exception 'Task unavailable' using errcode = 'P0002'; end if;
  if t.status <> 'cancelled' then
    raise exception 'Task already %', t.status using errcode = 'PT409'; end if;
  select * into c from public.supporter_connections where id = t.connection_id;
  if not public.prohor_support_connection_active(c) then
    raise exception 'Connection unavailable' using errcode = '42501'; end if;
  update public.supporter_tasks
    set status = 'assigned', cancelled_at = null, acknowledged_at = null, archived_at = null
    where id = t.id;
  return 'assigned';
end;
$$;

-- Delete a cancelled task for good (mother only), so test/old tasks can go.
create function public.prohor_delete_support_task(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); t public.supporter_tasks;
begin
  perform public.prohor_account_access();
  select * into t from public.supporter_tasks where id = p_id and mother_id = actor for update;
  if t.id is null then raise exception 'Task unavailable' using errcode = 'P0002'; end if;
  if t.status <> 'cancelled' then
    raise exception 'Task already %', t.status using errcode = 'PT409'; end if;
  delete from public.supporter_tasks where id = t.id;
  return 'deleted';
end;
$$;

-- Archive a finished (completed/cancelled) task out of the lanes.
create function public.prohor_archive_support_task(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); t public.supporter_tasks;
begin
  perform public.prohor_account_access();
  select * into t from public.supporter_tasks where id = p_id and mother_id = actor for update;
  if t.id is null then raise exception 'Task unavailable' using errcode = 'P0002'; end if;
  if t.status not in ('completed','cancelled') then
    raise exception 'Task already %', t.status using errcode = 'PT409'; end if;
  update public.supporter_tasks set archived_at = clock_timestamp() where id = t.id;
  return 'archived';
end;
$$;

-- List: same shape plus dueAt/priority/archivedAt. Archived tasks are
-- hidden from the supporter and marked for the mother.
create or replace function public.prohor_support_tasks() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  perform public.prohor_account_access();
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'connectionId', t.connection_id, 'kind', t.kind,
      'note', case when t.mother_id = actor or t.note_visible then t.note end, 'noteVisible', t.note_visible,
      'status', t.status, 'createdAt', t.created_at, 'acknowledgedAt', t.acknowledged_at, 'completedAt', t.completed_at,
      'cancelledAt', t.cancelled_at, 'dueAt', t.due_at, 'priority', t.priority, 'archivedAt', t.archived_at,
      'mine', t.mother_id = actor, 'connectionActive', public.prohor_support_connection_active(c))
      order by t.created_at desc)
    from public.supporter_tasks t join public.supporter_connections c on c.id = t.connection_id
    where (t.mother_id = actor and exists(select 1 from public.account_role_memberships where user_id = actor and role = 'mother' and status = 'approved'))
       or (t.supporter_id = actor and t.archived_at is null and public.prohor_support_connection_active(c))), '[]'::jsonb);
end;
$$;

do $$ declare fn record; begin
  for fn in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('prohor_assign_support_task_v2','prohor_edit_support_task',
      'prohor_restore_support_task','prohor_delete_support_task','prohor_archive_support_task','prohor_support_tasks') loop
    execute format('alter function %s owner to postgres', fn.signature);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn.signature);
  end loop;
end $$;
grant execute on function
  public.prohor_assign_support_task_v2(uuid, text, text, boolean, uuid, timestamptz, text),
  public.prohor_edit_support_task(uuid, text, text, boolean, timestamptz, text),
  public.prohor_restore_support_task(uuid), public.prohor_delete_support_task(uuid),
  public.prohor_archive_support_task(uuid), public.prohor_support_tasks()
  to authenticated;
commit;
