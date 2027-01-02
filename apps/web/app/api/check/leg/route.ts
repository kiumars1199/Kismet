// POST /api/check/leg { m | link, side? } (SPEC F2): looks up one leg for the combo checker. It returns lookup data only
// (title, side, price, venue): no chance, edge, score or sample, so it is not a free check. Scoring is POST /api/check/combo.
import { z } from "zod";
import { sameOrigin } from "@/lib/auth/server";
import { readJson, TOO_LARGE, tooLarge } from "@/lib/body";
import { notFound, withTier } from "@/lib/data/respond";
import { isOpenIn, noBet, NOT_OPEN } from "@/lib/check/open";
import { MAX_LINK, parseLink, resolveLink } from "@/lib/check/parse-link";
import { buildLeg } from "@/lib/check/response";
import { kalshiLinkHits } from "@/lib/check/kalshi-find";
import { kalshiLegMarket, kalshiLegOf } from "@/lib/check/kalshi-leg";
import { isKalshiId } from "@/lib/data/kalshi-detail";
import { getKalshiHomeStore, kalshiHomeOn } from "@/lib/data/kalshi-home";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  m: z.string().trim().min(1).max(120).optional(),
  link: z.string().trim().min(1).max(MAX_LINK).optional(),
  side: z.union([z.literal(0), z.literal(1)]).default(0),
}).strict().refine((b) => !!b.m !== !!b.link, { message: "Send m or link" });

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const raw = await readJson(req, 4 * 1024);
  if (raw === TOO_LARGE) return tooLarge();
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Send a market id or a link", code: "bad_request" }, { status: 400 });
  const { m: id, link, side } = parsed.data;

  return withTier(req, "markets", async (store, tier, me) => {
    const pasted = link ? parseLink(link) : null;
    let kid = id && isKalshiId(id) ? id : null, kside = side;
    if (pasted?.venue === "kalshi" && (await kalshiHomeOn(me))) {   // the Kalshi bet itself; the same bet on Polymarket only when Kalshi's list doesn't have it
      const ks = await getKalshiHomeStore(store).catch(() => undefined);
      const hits = ks ? kalshiLinkHits(ks, pasted.parts) : [];
      if (hits.length > 1) return Response.json({ hits });   // the game's link: which of its bets?
      if (hits[0]) { kid = hits[0].id; kside = hits[0].side_index; }
    }
    if (kid) {
      const km = await kalshiLegMarket(req, store, tier, me, kid);
      const k = km && kalshiLegOf(km, kside);
      return k ? Response.json(k.lookup) : Response.json({ error: NOT_OPEN, code: "not_found" }, { status: 404 });
    }
    let market = id ? (store.byId.get(id) ?? store.flagsById.get(id)) : undefined;
    if (pasted) market = resolveLink(pasted, store) ?? undefined;
    if (!market || !isOpenIn(market, store)) return noBet(store, pasted?.venue === "kalshi" && (await kalshiHomeOn(me)) ? pasted.parts : null);
    const out = buildLeg(market, side);
    return out ? Response.json(out) : notFound("Side");
  });
}
