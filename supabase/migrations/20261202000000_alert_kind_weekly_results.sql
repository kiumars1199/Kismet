-- UI v2 Alerts: a "weekly_results" alert rule kind (the Monday summary of the user's own logged bets).
-- Widens the kind check only (adds to the list from 20261122000600); no data changes, RLS unchanged.
alter table public.alert_rules drop constraint if exists alert_rules_kind_check;
alter table public.alert_rules add constraint alert_rules_kind_check
  check (kind in ('preset_match','market_price','edge_change','closing_soon','settled','big_trade','weekly_results'));
