// GET /api/parlays?<the Best bets query> → ParlaysResponse: up to 3 parlays of 2–3 games whose payouts multiply into
// the chosen payout range (owner, Dec 1 2026; lib/data/parlays.ts). Pro and Premium; Free gets { locked: true } and
// an upgrade card. The same for everyone with the same filters (no personal picks).
import { buildParlays, type ParlaysResponse } from "@/lib/data/parlays";
import { withTier } from "@/lib/data/respond";
import { can } from "@/lib/entitlements";
import { parse } from "@/lib/filters/url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = (req: Request) => withTier(req, "markets", (store, tier) => {
  if (!can(tier, "live_data")) return Response.json({ parlays: [], locked: true } satisfies ParlaysResponse);
  const f = { ...parse(new URL(req.url).searchParams), view: "flags" as const };
  return Response.json({ parlays: buildParlays(store, f) } satisfies ParlaysResponse);
});
