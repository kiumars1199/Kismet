// GET /api/suggest?q=<typed text>&tz=<IANA zone>&view=flags  (docs/13 § Suggestions as you type)
// At most 9 rows: teams/players/cities (3), topics (2), markets (4); the browser adds saved views and the
// "Search all" row. Plus `line`, how the query is understood ("Barcelona · Pays ~3x"). Target < 50 ms.
import { canBeta } from "@/lib/beta";
import { fullTitle } from "@/lib/card";
import { typedSides } from "@/lib/check/named-side";
import { polyTeamRows, TEAM_BETS, TEAM_POOL } from "@/lib/check/odds";
import { foundCache, kalshiSoon, kalshiWordHits } from "@/lib/check/kalshi-find";
import { getKalshiHomeStore } from "@/lib/data/kalshi-home";
import { z } from "zod";
import type { SuggestResponse } from "@/lib/api";
import type { Store } from "@/lib/data/store";
import { rangeSide } from "@/lib/data/gate";
import { withTier } from "@/lib/data/respond";
import { entityOf, topicsTyped } from "@/lib/data/suggest";
import { can } from "@/lib/entitlements";
import { betQuote } from "@/lib/betFigures";
import { apply } from "@/lib/filters/apply";
import { sideTyped } from "@/lib/filters/sideTyped";
import { FilterState } from "@/lib/filters/state";
import { describe, parse } from "@/lib/search/parse";
import { TAXONOMY, topicsOf } from "@/lib/taxonomy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Query = z.object({
  q: z.string().trim().max(120),
  tz: z.string().max(64).regex(/^[A-Za-z0-9_+\-/]+$/).optional(),
  view: z.enum(["markets", "flags"]).default("markets"),
}).strict();

// Open markets per topic, once per loaded store.
const topicCounts = new WeakMap<Store, Record<string, number>>();
function countsFor(store: Store) {
  let c = topicCounts.get(store);
  if (!c) {
    c = {};
    for (const m of store.markets) for (const id of topicsOf(m)) c[id] = (c[id] ?? 0) + 1;
    topicCounts.set(store, c);
  }
  return c;
}

export async function GET(req: Request): Promise<Response> {
  const sp = new URL(req.url).searchParams;
  const parsed = Query.safeParse({ q: sp.get("q") ?? "", tz: sp.get("tz") ?? undefined, view: sp.get("view") ?? undefined });
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "q");   // audit, Dec 12: say which parameter was wrong
    return Response.json({ error: field === "q" ? "q must be at most 120 characters" : `invalid ${field}` }, { status: 400 });
  }
  const { q, tz, view } = parsed.data;

  // Tier-shaped like /api/markets (docs/15): Free gets the delayed scan and returns as bands.
  return withTier(req, "suggest", async (store, tier, me) => {
    const exact = can(tier, "exact_edge");
    const empty: SuggestResponse = { q, line: "", entities: [], topics: [], markets: [] };
    if (!q) return Response.json(empty);
    // Dec 22: only Polymarket was suggested, while Today lists Kalshi
    const ks = canBeta(me, "kalshi") ? await kalshiSoon(getKalshiHomeStore(store)) : undefined;
    const p = parse(q, { cities: store.search.cities, tz, now: Date.now() });
    const text = p.text.join(" ");

    // "bulls" offered the Bills: a name a letter off is a guess, for when no bet has the words as typed (Dec 29)
    const entities = (text ? store.search.entities(text, 3, !store.search.has(text) && !ks?.search.has(text)) : []).flatMap((e) => {
      const rows = e.ids.flatMap((id) => store.byId.get(id) ?? []);
      if (!rows.length) return [];
      return [{ name: e.name, ...entityOf(rows, exact) }];   // T-cov2: "best" is the best Best bet's return, or none
    });

    // Topics: the last typed word as a prefix of a topic name or alias ("we" → Weather), minus topics already parsed.
    const counts = countsFor(store);
    const topics = topicsTyped(q)
      .filter((id) => !p.topics?.includes(id) && (counts[id] ?? 0) > 0)
      .map((id) => ({ id, label: TAXONOMY[id]?.label ?? id, count: counts[id]! }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 2);

    const page = apply(store, FilterState.parse({ q, tz, view, group_by_event: false, page_size: 4, ...(view === "flags" ? { verdicts: ["worth it", "thin"] } : {}) }), undefined, undefined, { quick: true, sideTyped });
    const kalshi = ks ? kalshiWordHits(ks, q, { tz }).slice(0, 3).map(({ id, question, side_index, outcome, pays }) => ({ id, question, side_index, outcome, pays, roi_pct: null })) : [];
    const read = (s: string) => parse(s, { cities: store.search.cities, tz });
    const teams = view === "flags" ? undefined : polyTeamRows(read(q), () => apply(store, { ...FilterState.parse({ q, tz, ...TEAM_BETS }), page_size: TEAM_POOL }, undefined, undefined, { quick: true }).rows)?.slice(0, 4);
    const markets: SuggestResponse["markets"] = [...kalshi, ...(view === "flags" ? page.rows : teams ?? typedSides(page.rows, q, read)).map((r) => {   // a team typed is that team's bet; a pick keeps the side it is a pick on
      const s = exact ? r.side : rangeSide(r.side);
      return {
        id: r.market.id, question: fullTitle(r.market, r.side),   // as its card names it, side included
         side_index: r.side.side_index,
        outcome: r.side.outcome, pays: betQuote(r.market, r.side).pays, roi_pct: s.roi_pct, ...(s.ranges ? { ranges: s.ranges } : {}),
      };
    })].slice(0, 4);

    const body: SuggestResponse = { q, line: describe(p), entities, topics, markets };
    return Response.json(body, { headers: foundCache(!!ks || !canBeta(me, "kalshi")) });
  });
}
