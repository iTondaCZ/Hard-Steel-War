-- Private report: run in Supabase SQL Editor. Missing dates are shown as zero.
with days as (
  select generate_series(
    (now() at time zone 'Europe/Prague')::date - 29,
    (now() at time zone 'Europe/Prague')::date,
    interval '1 day'
  )::date as day
)
select d.day as den, count(v.id) as navstevy,
  count(v.id) filter (where v.source = 'search') as vyhledavace,
  count(v.id) filter (where v.source = 'social') as socialni_site,
  count(v.id) filter (where v.device = 'mobile') as mobilni,
  count(v.id) filter (where v.consent_version is not null) as se_souhlasem,
  count(v.id) filter (where v.entry_page in ('news','article','community','videos','roadmap')) as vstup_pres_novinky,
  count(v.id) filter (where v.display_mode = 'app') as aplikace,
  count(v.id) filter (where v.ui_language = 'en') as anglicke_rozhrani
from days d left join public.hsw_visits v
  on v.created_at >= (d.day::timestamp at time zone 'Europe/Prague')
  and v.created_at < ((d.day + 1)::timestamp at time zone 'Europe/Prague')
group by d.day order by d.day desc;

-- Distribution by dimension, without exporting individual visit IDs.
select m.metric as ukazatel, m.value as hodnota, count(*) as navstevy
from public.hsw_visits v
cross join lateral (values
  ('hodina_praha', to_char(v.created_at at time zone 'Europe/Prague', 'HH24')),
  ('zdroj',v.source), ('platforma',v.provider), ('vstup',v.entry_page),
  ('zarizeni',v.device), ('system',v.os_family), ('prohlizec',v.browser_family),
  ('jazyk_prohlizece',v.language), ('jazyk_webu',v.ui_language),
  ('sirka_okna',v.width_group), ('rezim',v.display_mode)
) m(metric,value)
where v.consent_version = 1
  and v.created_at >= (((now() at time zone 'Europe/Prague')::date - 29)::timestamp at time zone 'Europe/Prague')
group by m.metric, m.value order by m.metric, count(*) desc, m.value;
