// "Want a bigger payout?" on /check: a bet from the same ranked Best bets list (lib/data via lib/topBets) that pays more than the one
// checked: from the same game, else the same sport, else the same kind of topic, taking the one with the highest chance to win. Nothing is computed here:
// every number is the list's own. null (the card is hidden) when the list has no such bet.
import type { Store } from "@/lib/data/store";
import { paysOf } from "@/lib/filters/apply";
import { honestList } from "@/lib/data/honest";
import { betQuote } from "@/lib/betFigures";
import { chanceOf } from "@/lib/chance-line";
import { fullTitle } from "@/lib/card";
import type { Side, StoreMarket } from "@/lib/types";
import { allRows } from "@/lib/topBets";

/** `question`: the bet in plain words, side included. `basis`: where `chance` comes from. Absent = our own estimate (a validated pick); "sharp" / "market" = the plain chance line of the ranked list (M2b). */
export interface BiggerPayout { id: string; side_index: 0 | 1; question: string; outcome: string; chance: number; price: number; pays: number; basis?: "sharp" | "market" }
/** At least this many times the checked bet's payout; a smaller step isn't a different bet. */
export const MIN_STEP = 1.25;

/** `allowed`: the only market ids the caller's plan may be shown (Free: its sample); undefined = the whole ranked list. */
export function biggerPayout(store: Store, marketId: string, side: 0 | 1, allowed?: ReadonlySet<string>): BiggerPayout | null {
  const cur = store.byId.get(marketId) ?? store.flagsById.get(marketId);
  const s = cur?.sides.find((x) => x.side_index === side);
  const curPays = s ? paysOf(s) : null;
  if (!cur || curPays === null) return null;
  const honest = honestList(store.meta);   // M2b: nothing validates, so the suggestion comes from the ranked list of open bets
  // honest: pays, price and chance all come from the one quote the row shows (betQuote: the US price on a US card)
  const paysAt = (r: { market: StoreMarket; side: Side }) => (honest ? betQuote(r.market, r.side).pays : paysOf(r.side));
  const rows = (honest ? allRows(store, { view: "flags", strict_tier: true, pays_min: curPays * MIN_STEP }) : allRows(store, { view: "flags", verdicts: ["worth it"] })).filter((r) => {
    const p = paysAt(r);
    return r.market.id !== marketId && (!allowed || allowed.has(r.market.id)) && p !== null && p >= curPays * MIN_STEP && typeof r.side.win_prob === "number" && typeof r.side.ask === "number";
  });
  // Same game, then same sport, then the same kind of thing (another sport for a sports bet). Nothing else (Jan 1): under an NFL check the
  // card offered "Paris high exactly 17°C", which a first-time visitor read as a mistake. No related bet → no card.
  const kind = (n: string | null | undefined) => (n ?? "").split(".")[0];
  const rank = (r: (typeof rows)[number]) => (r.market.event_id === cur.event_id ? 3 : r.market.niche === cur.niche ? 2 : kind(cur.niche) && kind(r.market.niche) === kind(cur.niche) ? 1 : 0);
  const chance = (r: (typeof rows)[number]) => (honest ? chanceOf(r.market, r.side).p : (r.side.win_prob as number));
  rows.sort((a, b) => rank(b) - rank(a) || chance(b) - chance(a));
  const r = rows[0] && rank(rows[0]) > 0 ? rows[0] : undefined;
  if (!r) return null;
  if (honest) {
    const c = chanceOf(r.market, r.side);
    const q = betQuote(r.market, r.side);
    return { id: r.market.id, side_index: r.side.side_index as 0 | 1, question: fullTitle(r.market, r.side), outcome: r.side.outcome, chance: c.p, basis: c.basis, price: q.ask as number, pays: q.pays! };
  }
  return { id: r.market.id, side_index: r.side.side_index as 0 | 1, question: fullTitle(r.market, r.side), outcome: r.side.outcome, chance: r.side.win_prob as number, price: r.side.ask as number, pays: paysOf(r.side)! };
}
