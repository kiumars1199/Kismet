-- pgTAP checks for the T-adm1 campaign link tables: `supabase test db`. Mirrors apps/web/test/campaigns-sql.test.ts (PGlite).
begin;
select plan(6);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'a@camp.test', 'authenticated', 'authenticated');
insert into public.campaign_links (id, slug, name) values ('00000000-0000-4000-8000-0000000000c1', 'purdue', 'Purdue dorms');
insert into public.campaign_scans (link_id) values ('00000000-0000-4000-8000-0000000000c1');
insert into public.campaign_signups (user_id, link_id) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-4000-8000-0000000000c1');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
-- the tables are revoked from clients (permission denied); RLS with no permissive policy is the second wall
select throws_ok($$select * from public.campaign_links$$, '42501', null, 'a signed-in user cannot read campaign links');
select throws_ok($$select * from public.campaign_signups$$, '42501', null, 'a user cannot read even their own attribution');
select throws_ok($$insert into public.campaign_links (slug, name) values ('evil', 'x')$$, null, null, 'clients cannot create links');
select throws_ok($$insert into public.campaign_scans (link_id) values ('00000000-0000-4000-8000-0000000000c1')$$, null, null, 'clients cannot add scans');
select throws_ok($$select public.admin_campaign_links(now())$$, null, null, 'clients cannot call admin_campaign_links');

reset role;
set local role anon;
select throws_ok($$select * from public.campaign_scans$$, '42501', null, 'anon cannot read scans');

select * from finish();
rollback;
