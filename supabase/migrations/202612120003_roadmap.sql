-- Public roadmap, two verified-email editors, independent 1–5 interest/excitement ratings.
begin;
create table if not exists public.hsw_roadmap_editors (
  slot smallint primary key check(slot in (1,2)),
  email text not null unique
);
insert into public.hsw_roadmap_editors(slot,email) values
  (1,'matej.andrysek@gmail.com'),(2,'tondamajer2010@gmail.com')
on conflict(slot) do update set email=excluded.email;
alter table public.hsw_roadmap_editors enable row level security;
revoke all on public.hsw_roadmap_editors from public,anon,authenticated;

create table if not exists public.hsw_roadmap_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check(char_length(btrim(title)) between 3 and 120),
  description text not null check(char_length(btrim(description)) between 10 and 3000),
  status text not null default 'todo' check(status in ('todo','doing','done')),
  position integer not null default 0 check(position between 0 and 10000),
  revision integer not null default 0,
  updated_at timestamptz not null default now()
);
create table if not exists public.hsw_roadmap_ratings (
  task_id uuid not null references public.hsw_roadmap_tasks(id) on delete cascade,
  user_id uuid not null references public.hsw_accounts(user_id) on delete cascade,
  want smallint check(want between 1 and 5),
  excited smallint check(excited between 1 and 5),
  primary key(task_id,user_id)
);
alter table public.hsw_roadmap_tasks enable row level security;
alter table public.hsw_roadmap_ratings enable row level security;
revoke all on public.hsw_roadmap_tasks,public.hsw_roadmap_ratings from public,anon,authenticated;

-- Resolve the verified address in auth.users, never from browser parameters or editable metadata.
create or replace function public.hsw_roadmap_is_editor()
returns boolean language sql stable security definer set search_path=''
as $$
  select exists(select 1 from auth.users u
    join public.hsw_roadmap_editors e on e.email=lower(u.email)
    join public.hsw_accounts a on a.user_id=u.id and a.delete_requested_at is null
    where u.id=auth.uid() and u.email_confirmed_at is not null
      and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false));
$$;
revoke all on function public.hsw_roadmap_is_editor() from public,anon,authenticated;

create or replace function public.hsw_roadmap()
returns jsonb language sql stable security definer set search_path=''
as $$
 select jsonb_build_object('can_edit',public.hsw_roadmap_is_editor(),'items',coalesce((
   select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'description',t.description,
     'status',t.status,'position',t.position,'revision',t.revision,'updated_at',t.updated_at,
     'want_average',r.want_average,'want_count',r.want_count,
     'excited_average',r.excited_average,'excited_count',r.excited_count,
     'my_want',mine.want,'my_excited',mine.excited) order by t.position,t.updated_at desc,t.id)
   from public.hsw_roadmap_tasks t
   left join lateral(select round(avg(v.want),1) want_average,count(v.want) want_count,
     round(avg(v.excited),1) excited_average,count(v.excited) excited_count
     from public.hsw_roadmap_ratings v join public.hsw_accounts a on a.user_id=v.user_id
     where v.task_id=t.id and a.delete_requested_at is null) r on true
   left join public.hsw_roadmap_ratings mine on mine.task_id=t.id and mine.user_id=auth.uid()
     and exists(select 1 from public.hsw_accounts a where a.user_id=auth.uid() and a.delete_requested_at is null)
 ),'[]'::jsonb));
$$;
create or replace function public.hsw_roadmap_save(
 p_title text,p_description text,p_status text,p_position integer default 0,p_id uuid default null,p_revision integer default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare result uuid;
begin
 if not public.hsw_roadmap_is_editor() then raise exception 'roadmap_editor_required'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 3 and 120
   or p_description is null or char_length(btrim(p_description)) not between 10 and 3000
   or p_status is null or p_status not in ('todo','doing','done')
   or p_position is null or p_position not between 0 and 10000 then raise exception 'invalid_roadmap_task'; end if;
 if p_id is null then
   insert into public.hsw_roadmap_tasks(title,description,status,position)
     values(btrim(p_title),btrim(p_description),p_status,p_position) returning id into result;
 else
   update public.hsw_roadmap_tasks set title=btrim(p_title),description=btrim(p_description),
     status=p_status,position=p_position,revision=revision+1,updated_at=now()
     where id=p_id and revision=p_revision returning id into result;
   if not found then raise exception 'roadmap_conflict'; end if;
 end if;
 return result;
end;
$$;
create or replace function public.hsw_roadmap_rate(p_task uuid,p_dimension text,p_value integer)
returns void language plpgsql security definer set search_path=''
as $$
declare a public.hsw_accounts:=public.hsw_current_account();
begin
 if p_dimension is null or p_dimension not in ('want','excited')
   or (p_value is not null and p_value not between 1 and 5) then raise exception 'invalid_roadmap_rating'; end if;
 perform 1 from public.hsw_accounts where user_id=a.user_id and delete_requested_at is null for update;
 if not found then raise exception 'account_deleted'; end if;
 perform 1 from public.hsw_roadmap_tasks where id=p_task;
 if not found then raise exception 'roadmap_task_missing'; end if;
 insert into public.hsw_roadmap_ratings(task_id,user_id,want,excited)
 values(p_task,a.user_id,case when p_dimension='want' then p_value end,case when p_dimension='excited' then p_value end)
 on conflict(task_id,user_id) do update set
   want=case when p_dimension='want' then p_value else hsw_roadmap_ratings.want end,
   excited=case when p_dimension='excited' then p_value else hsw_roadmap_ratings.excited end;
end;
$$;
revoke all on function public.hsw_roadmap() from public,anon,authenticated;
revoke all on function public.hsw_roadmap_save(text,text,text,integer,uuid,integer) from public,anon,authenticated;
revoke all on function public.hsw_roadmap_rate(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.hsw_roadmap() to anon,authenticated;
grant execute on function public.hsw_roadmap_save(text,text,text,integer,uuid,integer) to authenticated;
grant execute on function public.hsw_roadmap_rate(uuid,text,integer) to authenticated;
notify pgrst,'reload schema';
commit;
