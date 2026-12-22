// F12: the bets in one user's digest, built the way the site builds the home list for that user's plan (M2b: while nothing validates, the
// top of each payout range by chance, with the plain chance line).
//  - Pro and Premium: the live top bets (lib/data/respond listBody, tier "best", the user's own chosen topics).
//  - Free: the SAME Free daily sample the site shows that user on /bets that day, from the delayed Free store (listBody with
//    the user's sample key), so the email never holds a bet a Free user couldn't see on the site.
// Payouts are betQuote().paysText: after the fee, at the price the card shows, the same text as the site.
import "server-only";
import { betQuote } from "@/lib/betFigures";
import { freeView } from "@/lib/data/gate";
import { kalshiListBody, listBody } from "@/lib/data/respond";
import { isKalshiBet, kalshiHomeDefault, kalshiPaysText, kalshiTitle } from "@/lib/kalshiHome";
import { kalshiChanceLine } from "@/lib/kalshiChance";
import type { ApiRow } from "@/lib/api";
import type { Store } from "@/lib/data/store";
import type { Tier } from "@/lib/entitlements";
import { FilterState } from "@/lib/filters/state";
import { honestList } from "@/lib/data/honest";
import { BY_CHANCE, RANGES, chanceLine } from "@/lib/ice-home";
import { MAX_DIGEST_BETS, type DigestBet } from "./digest-templates";

export interface DigestStores { live: Store; free: Store }

export async function digestBets(stores: DigestStores, tier: Tier, userId: string, topics: string[]): Promise<DigestBet[]> {
  const paid = tier !== "free";
  const store = paid ? stores.live : freeView(stores.free);
  // Today lists Kalshi's bets (Dec 22: the email still listed Polymarket's); without Kalshi data, or with that default off, Polymarket's
  const list = async (f: FilterState) =>
    (kalshiHomeDefault() ? await kalshiListBody(store, { ...f, venue: "kalshi" }, tier, `u:${userId}`).catch(() => undefined) : undefined) ?? listBody(store, f, tier, `u:${userId}`);
  const honest = honestList(store.meta);
  const rows: ApiRow[] = [];
  if (honest) {
    // M2b: nothing validates: the top of each payout range of the home's own list (2 + 2 + 1), most likely first, the same for everyone with these topics
    for (const [i, r] of RANGES.entries()) {
      const f = FilterState.parse({ view: "flags", strict_tier: true, pays_min: r.min, pays_max: r.max, sort: BY_CHANCE, group_by_event: false, page_size: i === 2 ? 1 : 2, ...(topics.length ? { topics } : {}) });
      rows.push(...((await list(f))?.rows ?? []).slice(0, f.page_size));
    }
  } else {
    const f = FilterState.parse({ view: "flags", tier: "best", page_size: MAX_DIGEST_BETS, ...(topics.length ? { topics } : {}) });
    rows.push(...((await listBody(store, f, tier, `u:${userId}`))?.rows ?? []));
  }
  return rows.slice(0, MAX_DIGEST_BETS).map(({ market: m, side }) => ({
    id: m.id, ...(isKalshiBet(m) ? { title: `${m.niche.toUpperCase()} · ${kalshiTitle(m.question, side.outcome)}`, outcome: "" }   // the title names the side
      : { title: `${m.niche.toUpperCase()} · ${m.question}`, outcome: side.outcome }), ask: side.ask, fee: side.fee ?? null,
    pays: isKalshiBet(m) ? kalshiPaysText(side.ask) : betQuote(m, side).paysText, win_prob: side.win_prob, side_index: side.side_index, closes_at: m.closes_at,
    ...(honest ? { chance_line: isKalshiBet(m) ? kalshiChanceLine(m, side) : chanceLine(m, side) } : {}),
  }));
}
