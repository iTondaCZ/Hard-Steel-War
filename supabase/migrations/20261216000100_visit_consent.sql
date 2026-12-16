-- After 202611240001. Preserve historical rows (all new columns NULL).
begin;

revoke execute on function public.record_hsw_visit(uuid,text,text,text) from public, anon, authenticated;
alter table public.hsw_visits
  drop constraint hsw_visits_language_check,
  add constraint hsw_visits_language_check check (language in ('cs','sk','en','de','pl','other')),
  add column provider text check (provider in ('none','google','bing','seznam','duckduckgo','yahoo',
    'facebook','instagram','tiktok','youtube','discord','reddit','x')),
  add column entry_page text check (entry_page in ('game','scores','news','article','community','videos','roadmap')),
  add column browser_family text check (browser_family in ('edge','firefox','opera','chrome','safari','other')),
  add column os_family text check (os_family in ('android','ios','windows','macos','chromeos','linux','other')),
  add column ui_language text check (ui_language in ('cs','en')),
  add column width_group text check (width_group in ('xs','sm','md','lg')),
  add column display_mode text check (display_mode in ('app','web')),
  add column consent_version smallint check (consent_version = 1),
  add column consent_day date;

-- No account data or arbitrary URL / campaign strings. The client attests to
-- the choice, the server can validate the payload but cannot see a browser click.
create function public.record_hsw_visit_v2(
  visit_id uuid, consent_version smallint, consent_day date,
  visit_source text, visit_provider text, visit_page text, visit_device text,
  visit_language text, visit_ui text, visit_browser text, visit_os text,
  visit_width text, visit_mode text
) returns void language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'UTC')::date;
begin
  if num_nulls(visit_id, consent_version, consent_day, visit_source, visit_provider,
      visit_page, visit_device, visit_language, visit_ui, visit_browser, visit_os, visit_width, visit_mode) > 0
    or consent_version <> 1 or consent_day not between today - 365 and today
    or visit_id::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'Invalid visit' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('hsw_visits_rate_limit'));
  if (select count(*) from public.hsw_visits where created_at > now() - interval '1 minute') >= 60 then
    return;
  end if;
  insert into public.hsw_visits (id, source, device, language, provider, entry_page,
    browser_family, os_family, ui_language, width_group, display_mode, consent_version, consent_day)
  values (visit_id, visit_source, visit_device, visit_language, visit_provider, visit_page,
    visit_browser, visit_os, visit_ui, visit_width, visit_mode, consent_version, consent_day)
  on conflict (id) do nothing;
end;
$$;
revoke all on function public.record_hsw_visit_v2(uuid,smallint,date,text,text,text,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_hsw_visit_v2(uuid,smallint,date,text,text,text,text,text,text,text,text,text,text) to anon, authenticated;

select cron.schedule('hsw-expire-consented-visits', '37 3 * * *', $$
  delete from public.hsw_visits where consent_version is not null and created_at < now() - interval '90 days'
$$);

notify pgrst, 'reload schema';
commit;
