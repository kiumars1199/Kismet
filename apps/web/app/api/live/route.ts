// GET /api/live -> { games, at, unavailable? }: Kalshi's current price for games in progress (Pro and Premium). Signed out: 401 (middleware
// account wall, and here too). Free: 403, and no price leaves the server. Same body for every Pro / Premium viewer; polled about every 10 s,
// answered from a 10 s server cache (lib/data/live.ts), so people polling do not multiply Kalshi calls.
import { clientKey, rateLimit } from "@/lib/abuse";
import { pausedResponse } from "@/lib/account/pause";
import { getMe } from "@/lib/auth/server";
import { can } from "@/lib/entitlements";
import { liveOn, liveSnapshot } from "@/lib/data/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const H = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET(req: Request): Promise<Response> {
  const me = await getMe();
  if (!me.user && me.tier === "free") return Response.json({ error: "Sign in to use this.", signin: "/login" }, { status: 401, headers: H });
  const paused = pausedResponse(me);
  if (paused) return paused;
  if (!can(me.tier, "live_data")) return Response.json({ error: "Live bets are on Pro.", upgrade: "/pricing" }, { status: 403, headers: H });
  if (!liveOn(me)) return Response.json({ error: "Not available" }, { status: 404, headers: H });
  const refused = await rateLimit("book", clientKey(req, me.user?.id));
  if (refused) return refused;
  return Response.json(await liveSnapshot(), { headers: H });
}
