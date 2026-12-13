-- Editors can delete roadmap tasks. Votes go with the task (on delete cascade);
-- the private audit keeps the deleted row, with after_data null marking a deletion.
begin;
alter table public.hsw_roadmap_audit alter column after_data drop not null;

create or replace function public.hsw_roadmap_delete(p_id uuid,p_revision integer)
returns void language plpgsql security definer set search_path=''
as $$
declare previous jsonb;
begin
 -- Lock the current editor account so account deletion cannot race a write.
 perform 1 from public.hsw_accounts where user_id=auth.uid() and delete_requested_at is null for update;
 if not public.hsw_roadmap_is_editor() then raise exception 'roadmap_editor_required'; end if;
 if p_id is null or p_revision is null then raise exception 'invalid_roadmap_task'; end if;
 select to_jsonb(t) into previous from public.hsw_roadmap_tasks t where id=p_id for update;
 if previous is null then raise exception 'roadmap_task_missing'; end if;
 -- A task the other editor changed since it was opened is not deleted blind.
 if (previous->>'revision')::integer<>p_revision then raise exception 'roadmap_conflict'; end if;
 delete from public.hsw_roadmap_tasks where id=p_id;
 insert into public.hsw_roadmap_audit(task_id,editor_id,before_data,after_data) values(p_id,auth.uid(),previous,null);
end;
$$;
revoke all on function public.hsw_roadmap_delete(uuid,integer) from public,anon,authenticated;
grant execute on function public.hsw_roadmap_delete(uuid,integer) to authenticated;
notify pgrst,'reload schema';
commit;
