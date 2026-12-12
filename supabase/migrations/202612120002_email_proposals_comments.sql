-- Email-only proposals and per-article comments. Apply after 202612120001.
-- Email addresses are private contact data, not verified account identities.
begin;

alter table public.hsw_news_proposals add column if not exists contact_email text not null default ''
  check (char_length(contact_email) <= 254);
create index if not exists hsw_news_proposals_email_date
  on public.hsw_news_proposals(contact_email, created_at desc) where contact_email <> '';

-- Replace the former account-only proposal endpoint without ambiguous overloads.
drop function if exists public.hsw_news_propose(text,text,text,text);
create or replace function public.hsw_news_propose(
  p_kind text, p_title text, p_description text, p_email text, p_specs text default ''
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  email text := lower(btrim(coalesce(p_email, '')));
  result uuid;
begin
  if char_length(email) > 254 or email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if p_kind is null or p_kind not in ('tank', 'feature')
    or p_title is null or char_length(btrim(p_title)) not between 5 and 100
    or p_description is null or char_length(btrim(p_description)) not between 30 and 3000
    or char_length(coalesce(p_specs, '')) > 1200 then
    raise exception 'invalid_proposal' using errcode = '22023';
  end if;
  -- Concurrent requests for the same normalized email share the same cooldown.
  perform pg_advisory_xact_lock(hashtextextended('hsw-news-proposal:' || email, 0));
  if exists(select 1 from public.hsw_news_proposals
      where contact_email = email and created_at > now() - interval '5 minutes')
    or (select count(*) from public.hsw_news_proposals
      where contact_email = email and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'proposal_cooldown';
  end if;
  insert into public.hsw_news_proposals(kind, title, description, specs, contact_email)
    values(p_kind, btrim(p_title), btrim(p_description),
      case when p_kind = 'tank' then btrim(coalesce(p_specs, '')) else '' end, email)
    returning id into result;
  return result;
end;
$$;

-- Preserve private emails and distinguish guest suggestions from editorial topics.
create or replace function public.hsw_news_feed()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(row_data order by created_at desc), '[]'::jsonb)
  from (
    select p.created_at, jsonb_build_object(
      'id', p.id, 'kind', p.kind, 'title', p.title, 'description', p.description,
      'specs', p.specs, 'status', p.status, 'created_at', p.created_at,
      'author', case when p.contact_email <> '' then 'Komunitní návrh'
        else coalesce(a.username, 'Redakční námět') end,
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
    order by p.created_at desc limit 500
  ) visible;
$$;

create table if not exists public.hsw_news_comments (
  id uuid primary key default gen_random_uuid(),
  post_id text not null check (post_id ~ '^[a-z0-9][a-z0-9-]{0,99}$'),
  contact_email text not null check (char_length(contact_email) <= 254
    and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  display_name text not null default 'Čtenář' check (char_length(btrim(display_name)) between 1 and 40),
  body text not null check (char_length(btrim(body)) between 3 and 2000),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists hsw_news_comments_post_date
  on public.hsw_news_comments(post_id, created_at desc) where not hidden;
create index if not exists hsw_news_comments_email_date
  on public.hsw_news_comments(contact_email, created_at desc);
alter table public.hsw_news_comments enable row level security;
revoke all on public.hsw_news_comments from public, anon, authenticated;

-- Return only the most recent 200 visible comments for this article, oldest first.
create or replace function public.hsw_news_comments(p_post text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'author', c.display_name, 'body', c.body, 'created_at', c.created_at
  ) order by c.created_at, c.id), '[]'::jsonb)
  from (select id, display_name, body, created_at from public.hsw_news_comments
    where post_id = p_post and not hidden order by created_at desc, id desc limit 200) c;
$$;

create or replace function public.hsw_news_comment(
  p_post text, p_email text, p_body text, p_name text default ''
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  email text := lower(btrim(coalesce(p_email, '')));
  name text := coalesce(nullif(btrim(p_name), ''), 'Čtenář');
  result uuid;
begin
  if char_length(email) > 254 or email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if p_post is null or p_post !~ '^[a-z0-9][a-z0-9-]{0,99}$'
    or char_length(name) > 40 or p_body is null or char_length(btrim(p_body)) not between 3 and 2000 then
    raise exception 'invalid_comment' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('hsw-news-comment:' || email, 0));
  if exists(select 1 from public.hsw_news_comments
      where contact_email = email and created_at > now() - interval '30 seconds')
    or (select count(*) from public.hsw_news_comments
      where contact_email = email and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'comment_cooldown';
  end if;
  insert into public.hsw_news_comments(post_id, contact_email, display_name, body)
    values(p_post, email, name, btrim(p_body)) returning id into result;
  return result;
end;
$$;

revoke all on function public.hsw_news_propose(text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.hsw_news_comments(text) from public, anon, authenticated;
revoke all on function public.hsw_news_comment(text,text,text,text) from public, anon, authenticated;
grant execute on function public.hsw_news_propose(text,text,text,text,text) to anon, authenticated;
grant execute on function public.hsw_news_comments(text) to anon, authenticated;
grant execute on function public.hsw_news_comment(text,text,text,text) to anon, authenticated;
-- Existing feed grants and account-only voting are unchanged.
notify pgrst, 'reload schema';
commit;
