// POST /api/check/combo { legs: [{ m, side }] } (SPEC F2): the combo's inputs, one entry per leg (chance, sample, price, fee,
// basis). The whole combo is ONE check against the same daily Free allowance as /api/check, counted under a key of the
// sorted market:side list: re-scoring the same set is free; a different combo, or a single check after it, is the next
// check and answers 429 { code: "check_limit" }. Same for every account. More legs than the plan allows (Free 3, Pro 4,
// Premium no limit) answers 403 { code: "leg_limit" } before anything is counted.
import { z } from "zod";
import { sameOrigin } from "@/lib/auth/server";
import { readJson, TOO_LARGE, tooLarge } from "@/lib/body";
import { liveMarketBody, withTier } from "@/lib/data/respond";
import { comboLegsFor, legLimitText, MAX_COMBO_LEGS, MIN_COMBO_LEGS } from "@/lib/check/combo";
import { similarBasis } from "@/components/market/labels";
import { comboBaseOf } from "@/lib/check/compute";
import { kalshiLegMarket, kalshiLegOf, type KalshiLeg } from "@/lib/check/kalshi-leg";
import { isKalshiId } from "@/lib/data/kalshi-detail";
import { comboKey, countCheck } from "@/lib/check/limit";
import { isOpenIn, NOT_OPEN } from "@/lib/check/open";
import { buildCheck, type ComboLegsResponse } from "@/lib/check/response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Leg = z.object({ m: z.string().trim().min(1).max(120), side: z.union([z.literal(0), z.literal(1)]) }).strict();
const Body = z.object({ legs: z.array(Leg).min(MIN_COMBO_LEGS).max(MAX_COMBO_LEGS) }).strict();

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const raw = await readJson(req, 16 * 1024);   // up to MAX_COMBO_LEGS legs of 120-character ids
  if (raw === TOO_LARGE) return tooLarge();
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return Response.json({ error: `A parlay has ${MIN_COMBO_LEGS} to ${MAX_COMBO_LEGS} bets`, code: "bad_request" }, { status: 400 });
  const { legs } = parsed.data;
  if (new Set(legs.map((l) => l.m)).size !== legs.length) return Response.json({ error: "A bet can be in a parlay once", code: "duplicate" }, { status: 400 });

  return withTier(req, "markets", async (store, tier, me) => {
    if (legs.length > comboLegsFor(tier)) return Response.json({ error: legLimitText(tier), code: "leg_limit", max: comboLegsFor(tier) }, { status: 403 });

    const kalshi: (KalshiLeg | null)[] = await Promise.all(legs.map(async (l) => {
      const km = isKalshiId(l.m) ? await kalshiLegMarket(req, store, tier, me, l.m) : null;
      return km && kalshiLegOf(km, l.side);
    }));
    const markets = legs.map((l) => (isKalshiId(l.m) ? undefined : store.byId.get(l.m) ?? store.flagsById.get(l.m)));
    if (markets.some((m, i) => !kalshi[i] && (!m || !isOpenIn(m, store)))) return Response.json({ error: NOT_OPEN, code: "not_found" }, { status: 404 });

    const c = await countCheck(req, tier, me.user?.id, comboKey(legs), 0);
    if (!c.ok) return Response.json({ error: "Free includes 1 check a day. Upgrade for unlimited checks.", code: "check_limit", left: 0 }, { status: 429 });

    const out: ComboLegsResponse["legs"] = [];
    for (const [i, m] of markets.entries()) {
      const k = kalshi[i];
      if (k) { out.push({ m: legs[i]!.m, side: legs[i]!.side, base: k.base, basis: k.basis }); continue; }
      const body = await liveMarketBody(store, m!, tier, "pro");
      const one = buildCheck(body.market, legs[i]!.side, undefined, 100);
      if (!one) return Response.json({ error: "Side not found", code: "not_found" }, { status: 404 });
      // only what the combo view needs: the leg's inputs and basis (no per-leg chance/edge/score results, no other side)
      const side = one.sides.find((x) => x.index === one.side)!;
      // the leg's basis in the drawer's plain wording ("about 130 similar past bets in NFL match-winner bets")
      const ms = body.market.sides.find((x) => x.side_index === one.side);
      // the combo scores with the tray's inputs: the card's price (already in side.base) and the cautious chance (comboBaseOf)
      const base = ms ? comboBaseOf(body.market, ms) : side.base;
      out.push({ m: one.market.id, side: one.side, base, basis: ms ? similarBasis(body.market, ms) : side.basis });
    }
    return Response.json({ legs: out });
  });
}
