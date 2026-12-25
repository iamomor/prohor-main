-- User feedback: sidebar "Send feedback" -> admin inbox. No email is sent;
-- feedback is stored here and read in /account/admin.
--
-- Prerequisite: 20261224100000_doctor_onboarding.sql (public.prohor_admins,
-- public.prohor_is_admin()) and the account foundation
-- (public.profiles, public.prohor_account_access()).
--
-- Idempotent: safe to re-run. If some objects already exist (for example a
-- first run in the SQL editor before this file landed), they are kept and
-- only the policies/functions/grants are refreshed. Until this migration
-- runs, the API answers 503 migration_pending instead of pretending to save.
--
-- Security shape, same as doctor onboarding:
-- * Identity is auth.uid() inside the RPCs; the client never sends a user
--   id, name, email or role. The role is snapshotted from public.profiles.
-- * Direct table access is select-only under RLS (own rows, or a registered
--   admin). There are no insert/update/delete grants for the browser; all
--   writes go through the security-definer RPCs below.
-- * Retries are idempotent on (user_id, retry_key): a lost response can be
--   re-sent with the same key and returns the first row, not a duplicate.
-- * Rate limit: 5 per hour and 20 per day per account (PT429), checked
--   under a per-account advisory lock so parallel sends cannot race past it.
begin;

create table if not exists public.user_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  category text not null check (category in ('idea', 'problem', 'other')),
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  page_path text not null check (
    char_length(page_path) between 1 and 300
    and page_path like '/%' and page_path not like '//%'
    and page_path !~ '[[:space:]?#\\]'),
  role_snapshot text not null default 'member'
    check (role_snapshot in ('mother', 'provider', 'supporter', 'member')),
  retry_key uuid not null,
  status text not null default 'new' check (status in ('new', 'read', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(user_id) on delete set null,
  unique (user_id, retry_key)
);

-- If an earlier partial run created the table without some columns, add
-- them without touching existing rows.
alter table public.user_feedback
  add column if not exists category text,
  add column if not exists message text,
  add column if not exists page_path text,
  add column if not exists role_snapshot text not null default 'member',
  add column if not exists retry_key uuid,
  add column if not exists status text not null default 'new',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles(user_id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.user_feedback'::regclass and contype = 'u'
       and pg_get_constraintdef(oid) like '%(user_id, retry_key)%') then
    alter table public.user_feedback
      add constraint user_feedback_user_retry_key unique (user_id, retry_key);
  end if;
end $$;

create index if not exists user_feedback_user_created_idx
  on public.user_feedback (user_id, created_at desc);
create index if not exists user_feedback_status_created_idx
  on public.user_feedback (status, created_at desc);

alter table public.user_feedback enable row level security;
alter table public.user_feedback force row level security;
revoke all on public.user_feedback from public, anon, authenticated, service_role;
grant select on public.user_feedback to authenticated;
drop policy if exists user_feedback_self_or_admin_read on public.user_feedback;
create policy user_feedback_self_or_admin_read on public.user_feedback
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.prohor_is_admin()));

-- One DTO shape for submit/inbox/set-status. Not executable by the browser:
-- only the definer RPCs below call it, after their own authorization.
create or replace function public.prohor_feedback_dto(f public.user_feedback)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', f.id,
    'category', f.category,
    'message', f.message,
    'pagePath', f.page_path,
    'role', f.role_snapshot,
    'status', f.status,
    'displayName', (select display_name from public.profiles where user_id = f.user_id),
    'email', (select email from auth.users where id = f.user_id),
    'createdAt', f.created_at,
    'updatedAt', f.updated_at);
$$;

create or replace function public.prohor_feedback_submit(
  p_category text, p_message text, p_page_path text, p_retry_key uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  existing public.user_feedback;
  created public.user_feedback;
  actor_role text;
  recent_hour integer;
  recent_day integer;
begin
  perform public.prohor_account_access();
  if coalesce(p_category, '') not in ('idea', 'problem', 'other')
     or char_length(btrim(coalesce(p_message, ''))) not between 1 and 2000
     or char_length(coalesce(p_page_path, '')) not between 1 and 300
     or p_page_path not like '/%' or p_page_path like '//%'
     or p_page_path ~ '[[:space:]?#\\]'
     or p_retry_key is null then
    raise exception 'Invalid feedback' using errcode = '22023';
  end if;
  -- Serialize one account's sends so the idempotency check and the rate
  -- limit below cannot be raced by parallel requests.
  perform pg_advisory_xact_lock(hashtextextended('prohor_feedback:' || actor::text, 0));
  select * into existing from public.user_feedback
   where user_id = actor and retry_key = p_retry_key;
  if existing.id is not null then
    if existing.category = p_category
       and existing.message = btrim(p_message)
       and existing.page_path = p_page_path then
      return public.prohor_feedback_dto(existing)
        || jsonb_build_object('duplicate', true);
    end if;
    raise exception 'Retry key already used for different feedback'
      using errcode = 'PT409';
  end if;
  select count(*) filter (where created_at > clock_timestamp() - interval '1 hour'),
         count(*) filter (where created_at > clock_timestamp() - interval '1 day')
    into recent_hour, recent_day
    from public.user_feedback
   where user_id = actor and created_at > clock_timestamp() - interval '1 day';
  if recent_hour >= 5 or recent_day >= 20 then
    raise exception 'Feedback rate limit' using errcode = 'PT429';
  end if;
  select case when role in ('mother', 'provider', 'supporter', 'member')
              then role else 'member' end
    into actor_role
    from public.profiles where user_id = actor;
  insert into public.user_feedback
      (user_id, category, message, page_path, role_snapshot, retry_key)
    values (actor, p_category, btrim(p_message), p_page_path,
            coalesce(actor_role, 'member'), p_retry_key)
    returning * into created;
  return public.prohor_feedback_dto(created)
    || jsonb_build_object('duplicate', false);
end;
$$;

create or replace function public.prohor_feedback_inbox(
  p_status text default 'new', p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform public.prohor_account_access();
  if not public.prohor_is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if coalesce(p_status, 'new') not in ('new', 'all') then
    raise exception 'Invalid feedback filter' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(public.prohor_feedback_dto(item)
           order by item.created_at desc, item.id), '[]'::jsonb)
    into result
    from (select * from public.user_feedback
           where coalesce(p_status, 'new') = 'all' or status = 'new'
           order by created_at desc, id
           limit least(greatest(coalesce(p_limit, 50), 1), 100)) item;
  return result;
end;
$$;

create or replace function public.prohor_feedback_set_status(
  p_id uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); item public.user_feedback;
begin
  perform public.prohor_account_access();
  if not public.prohor_is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if p_id is null or coalesce(p_status, '') not in ('read', 'resolved') then
    raise exception 'Invalid feedback status' using errcode = '22023';
  end if;
  select * into item from public.user_feedback where id = p_id for update;
  if item.id is null then
    raise exception 'Feedback not found' using errcode = 'P0002';
  end if;
  if item.status = p_status then
    return public.prohor_feedback_dto(item);
  end if;
  if item.status = 'resolved' and p_status = 'read' then
    raise exception 'Resolved feedback cannot go back to read'
      using errcode = 'PT409';
  end if;
  update public.user_feedback
     set status = p_status, reviewed_by = actor,
         reviewed_at = clock_timestamp(), updated_at = clock_timestamp()
   where id = p_id
   returning * into item;
  return public.prohor_feedback_dto(item);
end;
$$;

do $$
declare fn record;
begin
  for fn in select p.oid::regprocedure signature from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('prohor_feedback_dto',
     'prohor_feedback_submit', 'prohor_feedback_inbox',
     'prohor_feedback_set_status') loop
    execute format('alter function %s owner to postgres', fn.signature);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn.signature);
  end loop;
end $$;
grant execute on function
  public.prohor_feedback_submit(text, text, text, uuid),
  public.prohor_feedback_inbox(text, integer),
  public.prohor_feedback_set_status(uuid, text) to authenticated;

notify pgrst, 'reload schema';
commit;
