// F12: the bets in one user's digest, built the way the site builds the home list for that user's plan (M2b: while nothing validates, the
// top of each payout range by chance, with the plain chance line).
//  - Pro and Premium: the live top bets (lib/data/respond listBody, tier "best", the user's own chosen topics).
//  - Free: the SAME Free daily sample the site shows that user on /bets that day, from the delayed Free store (listBody with
//    the user's sample key), so the email never holds a bet a Free user couldn't see on the site.
// Payouts are betQuote().paysText: after the fee, at the price the card shows, the same text as the site.
import "server-only";
import { timeIsStart } from "@/lib/format";
import { betQuote } from "@/lib/betFigures";
import { fullTitle } from "@/lib/card";
import { freeView } from "@/lib/data/gate";
import { kalshiListBody, listBody } from "@/lib/data/respond";
import { isKalshiBet, kalshiHomeDefault, kalshiPaysText, kalshiTitle } from "@/lib/kalshiHome";
import { kalshiChanceLine } from "@/lib/kalshiChance";
import type { ApiRow } from "@/lib/api";
import type { Store } from "@/lib/data/store";
import type { Tier } from "@/lib/entitlements";
import { withTopic } from "@/lib/taxonomy";
import { FilterState } from "@/lib/filters/state";
import { honestList } from "@/lib/data/honest";
import { BY_CHANCE, RANGES, chanceLine } from "@/lib/ice-home";
import { MAX_DIGEST_BETS, type DigestBet } from "./digest-templates";

export interface DigestStores { live: Store; free: Store }

export async function digestBets(stores: DigestStores, tier: Tier, userId: string, topics: string[]): Promise<DigestBet[]> {
  const paid = tier !== "free";
  const store = paid ? stores.live : freeView(stores.free);
  const honest = honestList(store.meta);
  const rows: ApiRow[] = [];
  /** The first `n` of a range that are not the other side of a bet already in the email: "not Scottie Scheffler · pays 1.19x" stood above "Scottie Scheffler ·
   *  pays 4.98x", to anyone with golf picked (Jan 2). */
  const add = (from: readonly ApiRow[], n: number) => rows.push(...from.filter((r) => !rows.some((x) => x.market.id === r.market.id)).slice(0, n));
  // M2b: the top of each payout range of the home's own list (2 + 2 + 1), most likely first, the same for everyone with these topics
  const ranged = RANGES.map((r) => FilterState.parse({ view: "flags", strict_tier: true, pays_min: r.min, pays_max: r.max, sort: BY_CHANCE, group_by_event: false, page_size: MAX_DIGEST_BETS, ...(topics.length ? { topics } : {}) })), count = [2, 2, 1];
  const key = `u:${userId}`;
  // Today lists Kalshi's bets, whatever Polymarket has (Dec 22: this email still listed Polymarket's). undefined: no Kalshi data, or that default is off
  const kalshi = kalshiHomeDefault() ? await Promise.all(ranged.map((f) => kalshiListBody(store, { ...f, venue: "kalshi" }, tier, key).catch(() => undefined))) : [];
  if (kalshi.some(Boolean)) {
    kalshi.forEach((page, i) => add(page?.rows ?? [], count[i]!));
  } else if (honest) {   // nothing on Polymarket validates
    for (const [i, f] of ranged.entries()) add((await listBody(store, f, tier, key))?.rows ?? [], count[i]!);
  } else {
    const f = FilterState.parse({ view: "flags", tier: "best", page_size: MAX_DIGEST_BETS, ...(topics.length ? { topics } : {}) });
    rows.push(...((await listBody(store, f, tier, key))?.rows ?? []));
  }
  return rows.slice(0, MAX_DIGEST_BETS).map(({ market: m, side }) => ({
    id: m.id, title: withTopic(m, isKalshiBet(m) ? kalshiTitle(m.question, side.outcome) : fullTitle(m, side)), outcome: "",   // the title names the side
    ask: side.ask, fee: side.fee ?? null,
    pays: isKalshiBet(m) ? kalshiPaysText(side.ask, m.fee_mult) : betQuote(m, side).paysText, win_prob: side.win_prob, side_index: side.side_index, closes_at: m.closes_at, ...(timeIsStart(m) ? { starts: true } : {}),
    ...(isKalshiBet(m) ? { chance_line: kalshiChanceLine(m, side) } : honest ? { chance_line: chanceLine(m, side) } : {}),
  }));
}
