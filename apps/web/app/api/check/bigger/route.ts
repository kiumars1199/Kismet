// GET /api/check/bigger?m=<id>&side=<0|1>: the "Want a bigger payout?" suggestion for a checked bet (lib/check/bigger.ts). Reads only
// the ranked list the caller's plan may see, and never counts as a check. { bigger: null } when there is nothing to suggest.
import { z } from "zod";
import { freeTop, withTier } from "@/lib/data/respond";
import { can } from "@/lib/entitlements";
import { biggerPayout, type BiggerPayout } from "@/lib/check/bigger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface BiggerResponse { bigger: BiggerPayout | null }
const Query = z.object({ m: z.string().trim().min(1).max(120), side: z.enum(["0", "1"]).default("0") }).strict();

export async function GET(req: Request): Promise<Response> {
  const sp = new URL(req.url).searchParams;
  const parsed = Query.safeParse({ m: sp.get("m") ?? "", side: sp.get("side") ?? "0" });
  if (!parsed.success) return Response.json({ error: "Send a market id" }, { status: 400 });
  // Free sees only its sample of the list: the suggestion comes from those bets, never from the paid list (audit, Dec 12: any id + side
  // walked the whole list one bet at a time)
  return withTier(req, "markets", (store, tier) => {
    const allowed = can(tier, "live_data") ? undefined : freeTop(store);
    return Response.json({ bigger: biggerPayout(store, parsed.data.m, parsed.data.side === "1" ? 1 : 0, allowed) } satisfies BiggerResponse, { headers: { "Cache-Control": "private, max-age=60" } });
  });
}
