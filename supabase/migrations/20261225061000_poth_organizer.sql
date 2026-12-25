begin;

create table public.poth_organizers (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  kind text not null check (kind in ('visit','template')),
  name text not null check (char_length(name) between 1 and 80 and name ~ '[^[:space:]]'),
  sections jsonb not null,
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.poth_organizers enable row level security;
revoke all on public.poth_organizers from public, anon, authenticated, service_role;

create function public.prohor_poth_organizer(
  p_action text, p_id uuid default null, p_revision integer default null,
  p_name text default null, p_sections jsonb default null, p_source uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  row_data public.poth_organizers%rowtype;
  source_data public.poth_organizers%rowtype;
  membership jsonb;
  premium boolean;
  needs_premium boolean;
  entry jsonb;
begin
  if not exists (select 1 from auth.users where id=actor and email is not null and email_confirmed_at is not null and not is_anonymous)
    or not exists (select 1 from public.account_role_memberships where user_id=actor and role='mother' and status='approved') then
    raise exception using errcode='42501', message='Approved mother required';
  end if;
  if p_action='list' then
    return coalesce((select jsonb_agg(to_jsonb(o)-'user_id' order by o.updated_at desc)
      from public.poth_organizers o where o.user_id=actor), '[]'::jsonb);
  end if;
  if p_action is null or p_action not in ('save','template','duplicate','apply','rename','delete')
    or p_id is null or p_revision is null or p_revision<0 then
    raise exception using errcode='22023', message='Invalid organizer action';
  end if;

  -- Same lock as activation/downgrade, held throughout authorization and persistence.
  perform pg_advisory_xact_lock(hashtextextended('prohor-membership:' || actor::text || ':mother',0));
  perform 1 from public.account_role_memberships where user_id=actor and role='mother' and status='approved' for share;
  if not found then raise exception using errcode='42501', message='Approved mother required'; end if;

  select * into row_data from public.poth_organizers where user_id=actor and id=p_id;
  if coalesce(row_data.revision,0)<>p_revision then
    raise exception using errcode='PT409', message='Organizer changed';
  end if;
  if p_action='delete' then
    if row_data.id is null then raise exception using errcode='P0002', message='Organizer unavailable'; end if;
    delete from public.poth_organizers where user_id=actor and id=p_id;
    return 'null'::jsonb;
  end if;
  if p_name is null or char_length(p_name) not between 1 and 80 or p_name !~ '[^[:space:]]' then
    raise exception using errcode='22023', message='Invalid organizer name';
  end if;
  needs_premium := true;
  if p_action='save' then
    if row_data.kind='template' or jsonb_typeof(p_sections) is distinct from 'array' then
      raise exception using errcode='22023', message='Invalid visit';
    end if;
    if jsonb_array_length(p_sections)>12 or octet_length(p_sections::text)>30000 then
      raise exception using errcode='22023', message='Visit too large';
    end if;
    for entry in select value from jsonb_array_elements(p_sections) loop
      if jsonb_typeof(entry)<>'object' then raise exception using errcode='22023', message='Invalid section'; end if;
      if entry - 'id' - 'title' - 'notes'<>'{}'::jsonb
        or jsonb_typeof(entry->'id') is distinct from 'string'
        or (entry->>'id') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        or jsonb_typeof(entry->'title') is distinct from 'string'
        or char_length(entry->>'title') not between 1 and 80 or (entry->>'title') !~ '[^[:space:]]'
        or jsonb_typeof(entry->'notes') is distinct from 'string'
        or char_length(entry->>'notes')>1500 then
        raise exception using errcode='22023', message='Invalid section';
      end if;
    end loop;
    if (select count(distinct value->>'id') from jsonb_array_elements(p_sections))<>jsonb_array_length(p_sections) then
      raise exception using errcode='22023', message='Duplicate section';
    end if;
    -- Editing the notes in an existing visit remains free, with its layout unchanged.
    if row_data.id is not null and row_data.name=p_name then
      needs_premium := (select coalesce(jsonb_agg(value-'notes' order by n),'[]') from jsonb_array_elements(row_data.sections) with ordinality x(value,n))
        <> (select coalesce(jsonb_agg(value-'notes' order by n),'[]') from jsonb_array_elements(p_sections) with ordinality x(value,n));
    end if;
    row_data.kind := 'visit';
  elsif p_action='rename' then
    if row_data.kind is distinct from 'template' then raise exception using errcode='P0002', message='Template unavailable'; end if;
    p_sections := row_data.sections;
  else
    if row_data.id is not null then raise exception using errcode='PT409', message='Organizer already exists'; end if;
    select * into source_data from public.poth_organizers where user_id=actor and id=p_source
      and kind=case when p_action='template' then 'visit' else 'template' end;
    if not found then raise exception using errcode='P0002', message='Layout unavailable'; end if;
    if jsonb_array_length(source_data.sections)=0 then raise exception using errcode='22023', message='Add a section first'; end if;
    select jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'title',value->>'title','notes','') order by n)
      into p_sections from jsonb_array_elements(source_data.sections) with ordinality x(value,n);
    row_data.kind := case when p_action='apply' then 'visit' else 'template' end;
  end if;

  if needs_premium then
    membership := public.prohor_membership('mother');
    premium := coalesce((membership->>'allowed')::boolean and membership#>>'{record,status}'='active'
      and membership#>>'{record,planId}' in ('mother_plus','care_pass','motherhood_pass')
      and (membership#>>'{record,startsAt}')::timestamptz <= clock_timestamp()
      and (membership#>>'{record,expiresAt}')::timestamptz > clock_timestamp(),false);
    if not premium then raise exception using errcode='42501', message='Poth Plus unavailable'; end if;
  end if;

  if row_data.id is null then
    if (select count(*) from public.poth_organizers where user_id=actor)>=60 then
      raise exception using errcode='22023', message='Organizer limit reached';
    end if;
    insert into public.poth_organizers(user_id,id,kind,name,sections)
      values(actor,p_id,row_data.kind,p_name,p_sections) returning * into row_data;
  else
    update public.poth_organizers set name=p_name, sections=p_sections, revision=revision+1, updated_at=clock_timestamp()
      where user_id=actor and id=p_id returning * into row_data;
  end if;
  return to_jsonb(row_data)-'user_id';
end;
$$;
revoke all on function public.prohor_poth_organizer(text,uuid,integer,text,jsonb,uuid) from public, anon, service_role;
grant execute on function public.prohor_poth_organizer(text,uuid,integer,text,jsonb,uuid) to authenticated;
commit;
