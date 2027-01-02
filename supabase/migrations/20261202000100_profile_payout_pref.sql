-- UI v2 onboarding: the payout range the user likes (Safer ~1.3x / ~2x / Big 3x+). Sets the default Best bets range tab.
-- Additive: one nullable column on the user's own profile row (own-row RLS already lets them read and update it).
alter table public.profiles add column if not exists payout_pref text check (payout_pref in ('safer','mid','big'));
