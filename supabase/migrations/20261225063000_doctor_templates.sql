begin;

create table public.doctor_templates (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  category text not null check (category in ('appointment','preparation','availability','follow_up','other')),
  content text not null check (char_length(content) between 1 and 1200 and content ~ '[^[:space:]]'),
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index doctor_templates_owner on public.doctor_templates(owner_id,updated_at desc,id);
alter table public.doctor_templates enable row level security;
revoke all on table public.doctor_templates from public, anon, authenticated, service_role;

create function public.prohor_doctor_templates(
  p_action text, p_id uuid default null, p_revision integer default null,
  p_title text default null, p_category text default null, p_content text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid := auth.uid();
  snapshot jsonb;
  membership jsonb;
  existing public.doctor_templates%rowtype;
  moment timestamptz;
begin
  if p_action is null or p_action not in ('list','create','edit','delete','copy')
    or ((p_action <> 'list') <> (p_id is not null))
    or ((p_action in ('edit','delete','copy')) <> (p_revision is not null))
    or p_revision < 1 then
    raise exception using errcode='22023', message='Invalid template operation';
  end if;
  if p_action in ('create','edit') then
    if p_title is null or char_length(btrim(p_title)) not between 1 and 80 or p_title !~ '[^[:space:]]'
      or p_category is null or p_category not in ('appointment','preparation','availability','follow_up','other')
      or p_content is null or char_length(p_content) not between 1 and 1200 or p_content !~ '[^[:space:]]' then
      raise exception using errcode='22023', message='Invalid template fields';
    end if;
  elsif p_title is not null or p_category is not null or p_content is not null then
    raise exception using errcode='22023', message='Unexpected template fields';
  end if;

  if p_action <> 'list' then
    -- Match the membership lock so downgrade cannot race a premium operation.
    perform pg_advisory_xact_lock(hashtextextended('prohor-membership:' || actor_id::text || ':doctor',0));
  end if;
  actor_id := prohor_care.actor('provider');
  snapshot := public.prohor_membership('doctor');
  membership := snapshot->'record';

  if p_action='list' then
    return jsonb_build_object('membership',snapshot,'rows',coalesce((
      select jsonb_agg(to_jsonb(t)-'owner_id' order by t.updated_at desc,t.id)
      from public.doctor_templates t where t.owner_id=actor_id
    ),'[]'::jsonb));
  end if;

  moment := clock_timestamp();
  if p_action in ('create','edit','copy') and (
    snapshot->>'allowed' is distinct from 'true'
    or membership->>'planId' is distinct from 'doctor_pro'
    or membership->>'status' is distinct from 'active'
    or (membership->>'startsAt')::timestamptz > moment
    or (membership->>'expiresAt')::timestamptz <= moment
  ) then
    raise exception using errcode='PT403', message='Active Doctor Pro required';
  end if;

  select * into existing from public.doctor_templates where id=p_id and owner_id=actor_id for update;
  if p_action='create' then
    if found then
      if (existing.title,existing.category,existing.content)=(btrim(p_title),p_category,p_content) then
        return to_jsonb(existing)-'owner_id';
      end if;
      raise exception using errcode='PT409', message='Template already exists';
    end if;
    if (select count(*) from public.doctor_templates where owner_id=actor_id)>=50 then
      raise exception using errcode='PT429', message='Template limit reached';
    end if;
    insert into public.doctor_templates(id,owner_id,title,category,content)
      values(p_id,actor_id,btrim(p_title),p_category,p_content) returning * into existing;
  else
    if not found then raise exception using errcode='P0002', message='Template unavailable'; end if;
    if existing.revision<>p_revision then raise exception using errcode='PT409', message='Template changed'; end if;
    if p_action='delete' then
      delete from public.doctor_templates where id=p_id and owner_id=actor_id;
      return null;
    elsif p_action='edit' then
      update public.doctor_templates set title=btrim(p_title),category=p_category,content=p_content,
        revision=revision+1,updated_at=moment where id=p_id and owner_id=actor_id returning * into existing;
    end if;
  end if;
  return to_jsonb(existing)-'owner_id';
end;
$$;

alter function public.prohor_doctor_templates(text,uuid,integer,text,text,text) owner to postgres;
revoke all on function public.prohor_doctor_templates(text,uuid,integer,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.prohor_doctor_templates(text,uuid,integer,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
