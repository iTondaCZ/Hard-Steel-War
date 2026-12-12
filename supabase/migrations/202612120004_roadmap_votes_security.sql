begin;
alter table public.hsw_roadmap_tasks add column if not exists completed_at timestamptz;
update public.hsw_roadmap_tasks set completed_at=updated_at where status='done' and completed_at is null;
create table if not exists public.hsw_roadmap_votes (
 task_id uuid not null references public.hsw_roadmap_tasks(id) on delete cascade,
 user_id uuid not null references public.hsw_accounts(user_id) on delete cascade,
 value smallint not null check(value in (-1,1)),
 primary key(task_id,user_id)
);
create table if not exists public.hsw_roadmap_audit (
 id bigint generated always as identity primary key,
 task_id uuid not null,
 editor_id uuid not null,
 before_data jsonb,
 after_data jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.hsw_roadmap_votes enable row level security;
alter table public.hsw_roadmap_audit enable row level security;
revoke all on public.hsw_roadmap_votes,public.hsw_roadmap_audit from public,anon,authenticated;

-- Status is an enum-like fixed set. Completion age cannot be extended by editing text.
create or replace function public.hsw_roadmap_task_guard()
returns trigger language plpgsql set search_path=''
as $$
declare folded text;
begin
 if new.status not in ('todo','doing','done') then raise exception 'invalid_roadmap_task'; end if;
 if new.status='done' then
   if tg_op='UPDATE' and old.status='done' then new.completed_at=old.completed_at;
   else new.completed_at=now(); end if;
 else new.completed_at=null; end if;
 folded=translate(lower(new.title||' '||new.description),'áčďéěíňóřšťúůýž','acdeeinorstuuyz');
 folded=replace(replace(replace(folded,chr(8203),''),chr(8204),''),chr(8205),'');
 if folded ~ '(detsk[a-z]*.{0,40}porn|child.{0,40}porn|csam)'
   or (new.title||new.description) ~ '<[[:space:]]*/?[[:space:]]*[a-zA-Z!][^>]*>'
   or (new.title||new.description) ~ '[[:cntrl:]]' and (replace(replace(new.title||new.description,chr(10),''),chr(13),'')) ~ '[[:cntrl:]]'
 then raise exception 'roadmap_content_rejected'; end if;
 return new;
end;
$$;
revoke all on function public.hsw_roadmap_task_guard() from public,anon,authenticated;
drop trigger if exists hsw_roadmap_task_guard on public.hsw_roadmap_tasks;
create trigger hsw_roadmap_task_guard before insert or update on public.hsw_roadmap_tasks
 for each row execute function public.hsw_roadmap_task_guard();

create or replace function public.hsw_roadmap()
returns jsonb language sql stable security definer set search_path=''
as $$
 select jsonb_build_object('can_edit',public.hsw_roadmap_is_editor(),'items',coalesce((
   select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'description',t.description,
     'status',t.status,'position',t.position,'revision',t.revision,'updated_at',t.updated_at,
     'completed_at',t.completed_at,'score',v.score,'upvotes',v.upvotes,'downvotes',v.downvotes,
     'my_vote',coalesce(mine.value,0)) order by t.position,t.updated_at desc,t.id)
   from public.hsw_roadmap_tasks t
   left join lateral(select coalesce(sum(r.value),0) score,
     count(*) filter(where r.value=1) upvotes,count(*) filter(where r.value=-1) downvotes
     from public.hsw_roadmap_votes r join public.hsw_accounts a on a.user_id=r.user_id
     where r.task_id=t.id and a.delete_requested_at is null) v on true
   left join public.hsw_roadmap_votes mine on mine.task_id=t.id and mine.user_id=auth.uid()
     and exists(select 1 from public.hsw_accounts a where a.user_id=auth.uid() and a.delete_requested_at is null)
   where t.status<>'done' or t.completed_at>now()-interval '7 days'
 ),'[]'::jsonb));
$$;
create or replace function public.hsw_roadmap_save(
 p_title text,p_description text,p_status text,p_position integer default 0,p_id uuid default null,p_revision integer default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare result uuid; previous jsonb;
begin
 -- Lock the current editor account so account deletion cannot race a write.
 perform 1 from public.hsw_accounts where user_id=auth.uid() and delete_requested_at is null for update;
 if not public.hsw_roadmap_is_editor() then raise exception 'roadmap_editor_required'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 3 and 120
   or p_description is null or char_length(btrim(p_description)) not between 10 and 3000
   or p_status is null or p_status not in ('todo','doing','done')
   or p_position is null or p_position not between 0 and 10000 then raise exception 'invalid_roadmap_task'; end if;
 if p_id is null then
   insert into public.hsw_roadmap_tasks(title,description,status,position)
     values(btrim(p_title),btrim(p_description),p_status,p_position) returning id into result;
 else
   select to_jsonb(t) into previous from public.hsw_roadmap_tasks t where id=p_id for update;
   update public.hsw_roadmap_tasks set title=btrim(p_title),description=btrim(p_description),
     status=p_status,position=p_position,revision=revision+1,updated_at=now()
     where id=p_id and revision=p_revision returning id into result;
   if not found then raise exception 'roadmap_conflict'; end if;
 end if;
 insert into public.hsw_roadmap_audit(task_id,editor_id,before_data,after_data)
   select result,auth.uid(),previous,to_jsonb(t) from public.hsw_roadmap_tasks t where id=result;
 return result;
end;
$$;
create or replace function public.hsw_roadmap_vote(p_task uuid,p_value integer)
returns void language plpgsql security definer set search_path=''
as $$
declare a public.hsw_accounts:=public.hsw_current_account();
begin
 if p_value is null or p_value not in (-1,0,1) then raise exception 'invalid_roadmap_vote'; end if;
 perform 1 from public.hsw_accounts where user_id=a.user_id and delete_requested_at is null for update;
 if not found then raise exception 'account_deleted'; end if;
 perform 1 from public.hsw_roadmap_tasks where id=p_task and (status<>'done' or completed_at>now()-interval '7 days');
 if not found then raise exception 'roadmap_task_missing'; end if;
 if p_value=0 then delete from public.hsw_roadmap_votes where task_id=p_task and user_id=a.user_id;
 else insert into public.hsw_roadmap_votes(task_id,user_id,value) values(p_task,a.user_id,p_value)
   on conflict(task_id,user_id) do update set value=excluded.value; end if;
end;
$$;
revoke all on function public.hsw_roadmap_vote(uuid,integer) from public,anon,authenticated;
grant execute on function public.hsw_roadmap_vote(uuid,integer) to authenticated;
-- Retire the previous two-scale voting API; old clients cannot keep writing ratings.
revoke all on function public.hsw_roadmap_rate(uuid,text,integer) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
