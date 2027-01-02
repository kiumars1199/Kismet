-- T-adm1: admin campaign links (/admin/share). A named link kismetodds.com/j/<slug> (QR on a flyer, a bio link); each
-- visit counts as a scan, and a new account that arrived through the link is attributed to it (first touch, once).
-- Additive only. Written only by the web app's server with the service role (apps/web/lib/campaigns/server.ts), after
-- the admin guard for links and from /j/<slug> and the first sign-in for scans and sign-ups. RLS on, no permissive
-- policies: anon and signed-in users can neither read nor write any of it (an attributed user can't see their own
-- row either). Scans store no IP, no user agent, no URL: just the link and the time (like funnel_events).
-- Applied by the owner (ops/supabase-setup.sh or `supabase db push`). Until then /j/<slug> sends everyone to / and
-- /admin/share says the migration is missing; sign-in is never affected.

-- ---------------------------------------------------------------- links
create table public.campaign_links (
  id uuid primary key default gen_random_uuid(),
  -- 2-32 chars, lowercase letters and digits with single inner hyphens (lib/campaigns/core.ts isCampaignSlug).
  -- Unique forever: an archived slug is never reused, so old QR codes can't start crediting a new campaign.
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 32),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz                         -- null = live; archived links send visitors to / and stop counting scans
);
alter table public.campaign_links enable row level security;
revoke all on public.campaign_links from anon, authenticated;

-- ---------------------------------------------------------------- scans (one row per counted visit)
create table public.campaign_scans (
  id bigint generated always as identity primary key,
  link_id uuid not null references public.campaign_links on delete cascade,
  created_at timestamptz not null default now()
);
create index campaign_scans_link_time on public.campaign_scans (link_id, created_at);
alter table public.campaign_scans enable row level security;
revoke all on public.campaign_scans from anon, authenticated;

-- ---------------------------------------------------------------- sign-ups (first touch: one row per account, ever)
create table public.campaign_signups (
  user_id uuid primary key references auth.users on delete cascade,
  link_id uuid not null references public.campaign_links on delete cascade,
  created_at timestamptz not null default now()
);
create index campaign_signups_link_time on public.campaign_signups (link_id, created_at);
alter table public.campaign_signups enable row level security;
revoke all on public.campaign_signups from anon, authenticated;

-- T-280 (20261120000000_oauth_clients_no_tables.sql): an OAuth app's token never reads or writes these tables.
do $$
declare t text;
begin
  foreach t in array array['campaign_links', 'campaign_scans', 'campaign_signups'] loop
    execute format('drop policy if exists "no oauth clients" on public.%I', t);
    execute format(
      'create policy "no oauth clients" on public.%I as restrictive for all to anon, authenticated '
      'using ((select auth.jwt() ->> ''client_id'') is null) with check ((select auth.jwt() ->> ''client_id'') is null)', t);
  end loop;
end $$;

-- Admin: every link with its counts. "Today" starts at p_today, the start of the admin's day computed by the app
-- (lib/campaigns/core.ts dayStart), so no time zone name reaches SQL. Live links first, then newest first.
create or replace function public.admin_campaign_links(p_today timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id, 'slug', l.slug, 'name', l.name, 'created_at', l.created_at, 'archived_at', l.archived_at,
    'scans_today', (select count(*) from public.campaign_scans s where s.link_id = l.id and s.created_at >= p_today),
    'scans_total', (select count(*) from public.campaign_scans s where s.link_id = l.id),
    'signups_today', (select count(*) from public.campaign_signups c where c.link_id = l.id and c.created_at >= p_today),
    'signups_total', (select count(*) from public.campaign_signups c where c.link_id = l.id)
  ) order by (l.archived_at is not null), l.created_at desc), '[]'::jsonb)
  from public.campaign_links l;
$$;
revoke all on function public.admin_campaign_links(timestamptz) from public, anon, authenticated;
grant execute on function public.admin_campaign_links(timestamptz) to service_role;
