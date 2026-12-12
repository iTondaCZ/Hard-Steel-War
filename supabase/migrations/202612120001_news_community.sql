-- Hard Steel News: shared proposals and one reversible support vote per player/proposal.
-- Apply after 202611240002. Editorial articles are versioned in news-data.js.
begin;

create table if not exists public.hsw_news_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.hsw_accounts(user_id) on delete cascade,
  kind text not null check (kind in ('tank', 'feature')),
  title text not null check (char_length(btrim(title)) between 5 and 100),
  description text not null check (char_length(btrim(description)) between 30 and 3000),
  specs text not null default '' check (char_length(specs) <= 1200),
  status text not null default 'idea' check (status in ('idea', 'planned', 'in_progress', 'done', 'declined')),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.hsw_news_votes (
  proposal_id uuid not null references public.hsw_news_proposals(id) on delete cascade,
  user_id uuid not null references public.hsw_accounts(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (proposal_id, user_id)
);
create index if not exists hsw_news_proposals_user_date on public.hsw_news_proposals(user_id, created_at desc);
create index if not exists hsw_news_proposals_visible on public.hsw_news_proposals(created_at desc) where not hidden;
create index if not exists hsw_news_votes_user on public.hsw_news_votes(user_id);
alter table public.hsw_news_proposals enable row level security;
alter table public.hsw_news_votes enable row level security;
revoke all on public.hsw_news_proposals, public.hsw_news_votes from public, anon, authenticated;

-- No emails, account UUIDs or lists of voters are exposed by the public feed.
create or replace function public.hsw_news_feed()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(row_data order by created_at desc), '[]'::jsonb)
  from (
    select p.created_at, jsonb_build_object(
      'id', p.id, 'kind', p.kind, 'title', p.title, 'description', p.description,
      'specs', p.specs, 'status', p.status, 'created_at', p.created_at,
      'author', coalesce(a.username, 'Redakční námět'),
      'votes', (select count(*) from public.hsw_news_votes v
        join public.hsw_accounts voter on voter.user_id = v.user_id and voter.delete_requested_at is null
        where v.proposal_id = p.id),
      'my_vote', exists(select 1 from public.hsw_news_votes v
        join public.hsw_accounts voter on voter.user_id = v.user_id and voter.delete_requested_at is null
        where v.proposal_id = p.id and v.user_id = auth.uid())
    ) as row_data
    from public.hsw_news_proposals p
    left join public.hsw_accounts a on a.user_id = p.user_id
    where not p.hidden and (p.user_id is null or a.delete_requested_at is null)
    order by p.created_at desc
    limit 500
  ) visible;
$$;

create or replace function public.hsw_news_propose(p_kind text, p_title text, p_description text, p_specs text default '')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  a public.hsw_accounts := public.hsw_current_account();
  result uuid;
begin
  if p_kind is null or p_kind not in ('tank', 'feature')
    or p_title is null or char_length(btrim(p_title)) not between 5 and 100
    or p_description is null or char_length(btrim(p_description)) not between 30 and 3000
    or char_length(coalesce(p_specs, '')) > 1200 then
    raise exception 'invalid_proposal' using errcode = '22023';
  end if;
  -- Serialize submissions by this account, including requests from two tabs.
  perform 1 from public.hsw_accounts where user_id = a.user_id and delete_requested_at is null for update;
  if not found then raise exception 'account_deleted'; end if;
  if exists(select 1 from public.hsw_news_proposals
      where user_id = a.user_id and created_at > now() - interval '5 minutes')
    or (select count(*) from public.hsw_news_proposals
      where user_id = a.user_id and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'proposal_cooldown';
  end if;
  insert into public.hsw_news_proposals(user_id, kind, title, description, specs)
    values (a.user_id, p_kind, btrim(p_title), btrim(p_description),
      case when p_kind = 'tank' then btrim(coalesce(p_specs, '')) else '' end)
    returning id into result;
  return result;
end;
$$;

-- Set the desired state rather than toggle: retries cannot accidentally undo a vote.
create or replace function public.hsw_news_vote(p_proposal uuid, p_support boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  a public.hsw_accounts := public.hsw_current_account();
  proposal public.hsw_news_proposals;
begin
  if p_support is null then raise exception 'proposal_unavailable'; end if;
  perform 1 from public.hsw_accounts where user_id = a.user_id and delete_requested_at is null for update;
  if not found then raise exception 'account_deleted'; end if;
  select * into proposal from public.hsw_news_proposals where id = p_proposal for update;
  if not found or proposal.hidden or (p_support and proposal.status not in ('idea', 'planned', 'in_progress'))
    or (proposal.user_id is not null and not exists(select 1 from public.hsw_accounts
      where user_id = proposal.user_id and delete_requested_at is null)) then
    raise exception 'proposal_unavailable';
  end if;
  if p_support then
    insert into public.hsw_news_votes(proposal_id, user_id) values(p_proposal, a.user_id)
      on conflict (proposal_id, user_id) do nothing;
  else
    delete from public.hsw_news_votes where proposal_id = p_proposal and user_id = a.user_id;
  end if;
  return jsonb_build_object('votes', (select count(*) from public.hsw_news_votes v
    join public.hsw_accounts voter on voter.user_id = v.user_id and voter.delete_requested_at is null
    where proposal_id = p_proposal), 'my_vote', p_support);
end;
$$;

revoke all on function public.hsw_news_feed() from public, anon, authenticated;
revoke all on function public.hsw_news_propose(text,text,text,text) from public, anon, authenticated;
revoke all on function public.hsw_news_vote(uuid,boolean) from public, anon, authenticated;
grant execute on function public.hsw_news_feed() to anon, authenticated;
grant execute on function public.hsw_news_propose(text,text,text,text) to authenticated;
grant execute on function public.hsw_news_vote(uuid,boolean) to authenticated;

-- Starting discussion topics, deliberately zero votes, no fictional player identities.
insert into public.hsw_news_proposals(id, kind, title, description, specs, created_at) values
  ('e9621212-0001-4000-8000-000000000001', 'tank', 'Custom tank: Ocelový průzkumník',
   'Námět na smyšlený lehký komunitní tank zaměřený na průzkum a obchvaty. Vysokou pohyblivost by vyvažoval slabý pancíř a menší dělo. Přesné parametry by před zařazením vyžadovaly testování a vyvážení.',
   'Koncept: lehký průzkumný tank. Slabiny: nízká odolnost a omezená palebná síla. Jde o návrh, nikoli oznámené vozidlo.', '2026-12-12T10:00:00+01:00'),
  ('e9621212-0001-4000-8000-000000000002', 'feature', 'Editor vlastních pravidel bitvy',
   'Námět na rozšíření soukromých bitev o vlastní pravidla: omezení vozidel, délku bitvy a dostupnou výzbroj. Hráči by mohli pořádat tematické souboje s přáteli. Vlastní pravidla by se nezapočítávala do soutěžního TOP 5.',
   '', '2026-12-12T10:00:00+01:00')
on conflict (id) do nothing;

notify pgrst, 'reload schema';
commit;
