// F1: a pasted market link → which venue and which slug/ticker it names. Pure; resolveLink() finds the market.
import type { StoreMarket } from "@/lib/types";

export type ParsedLink = { venue: "polymarket" | "polymarket-us" | "kalshi"; parts: string[] };

/** A phone's share sheet pastes the bet's title with its link ("Colts vs. Texans https://polymarket.com/event/…"), and that was searched
 *  as words and found nothing (Dec 24). When the text holds exactly one Kalshi, Polymarket or Kismet address among other words, that address is
 *  the link. Words with no such address, or with two, stay words.
 *  One token alone that is an address loses what a sentence or a mail app left around it: the full stop after it, the <…>, (…) or quotes
 *  around it. "…/kxnbagame-26nov19lacsas." was looked up with the full stop as part of the bet's name and never found, and
 *  "<https://kalshi.com/…>" was searched as a word (Dec 25). One token that is not an address (a team's name) is returned as it is. */
const ADDRESS = /^[<(\["'“‘]*(?:https?:\/\/|www\.|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|us|net|org|co|app|io)\/)/i;
const AROUND = { before: /^[<(\["'“‘]+/, after: /[.,;:!?)\]>"'”’]+$/ };
const VENUE_LINK = /(?:https?:\/\/)?(?:(?:www|app|trade)\.)?(?:polymarket\.(?:com|us)|kalshi\.com|kismetodds\.com)\/\S+/gi;
/** A link pasted twice with nothing between ("https://kalshi.com/…-houhttps://kalshi.com/…-hou": a second tap on Paste) reads as one
 *  long address that goes nowhere: "We couldn't find an open bet at that link" (Jan 2). A new "http(s)://" in the middle starts a new one. */
const unglue = (s: string) => s.replace(/([^\s<(\["'“‘=?#])(?=https?:\/\/)/gi, "$1 ");   // not after an opening "<", "(" or quote: that is one link with something around it; nor after "=", "?" or "#": that is an address carried in a link's own tail (review, Jan 2). No look-behind: older iPhones cannot read one (e2e/older-iphones.spec.ts)
export function linkIn(input: string): string {
  const raw = input.trim();
  const apart = unglue(raw);
  if (!/\s/.test(apart)) return ADDRESS.test(raw) ? raw.replace(AROUND.before, "").replace(AROUND.after, "") : raw;
  const found = venueLinks(apart);
  // two different bets glued together: kept apart, so they are never read as one address (and the first one's bet opened)
  return found.length === 1 ? found[0]! : found.length > 1 ? apart : raw;
}
/** The different Kalshi, Polymarket and Kismet links in a paste. A share text that repeats its own link holds one (Jan 1). */
export function venueLinks(input: string): string[] {
  // One bet written two ways (with and without "https://www.", a tracking tail, a closing slash) is one link: the first way it was written.
  // Our own links name the bet or the parlay after the "?" (/check?m=…, /check/combo?legs=…): two of them counted as one, and the first opened.
  const ours = (l: string) => (/^(?:https?:\/\/)?(?:www\.)?kismetodds\.com\//i.test(l) ? (l.replace(/#.*$/, "").split("?")[1] ?? "").split("&").filter((x) => /^(?:m|legs)=|^side=1$/.test(x)).sort().join("&") : "");
  const same = (l: string) => l.replace(/[?#].*$/, "").replace(/^https?:\/\//i, "").replace(/^(www|app|trade)\./i, "").replace(/\/+$/, "").toLowerCase() + ours(l).toLowerCase();
  const seen = new Map<string, string>();
  for (const l of unglue(input).match(VENUE_LINK) ?? []) { const clean = l.replace(AROUND.after, ""); if (!seen.has(same(clean))) seen.set(same(clean), clean); }
  return [...seen.values()];
}
/** Said for a paste of two or more different bets' links: it was searched as words, and answered "That's too long to search. Type a
 *  team or a topic." or "No open bets match those words." (Jan 1). Never the first one silently: that could spend the day's free check
 *  on a bet the person did not mean. */
export const MANY_LINKS = "That's more than one link. Paste one at a time.";

/** A Polymarket game page's address ends in the game's own slug: league, the two teams, the date ("nba-hou-mem-2026-12-18"). */
const GAME_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+){2,}-\d{4}-\d{2}-\d{2}$/i;

/** A language at the front of a Polymarket address: "es", "zh", "pt-BR", "zh-Hant". */
const LANGUAGE = /^[a-z]{2}(?:-[A-Za-z]{2,4})?$/;

/** Accepts polymarket.com/event/<slug>[/<market-slug>] or /market/<market-slug>, polymarket.us/event/<slug> or /market/<slug>,
 *  a Polymarket game page (polymarket.com/sports/nba/nba-hou-mem-2026-12-18, also …/games/week/3/<game>: the address in the browser
 *  when a game is open, refused as "doesn't go to a bet" until Dec 24), and kalshi.com/markets/<series>[/<title>[/<ticker>]].
 *  Anything else (or not a URL) → null. A sports list (/sports/nba/games, /sports/nba/hub) names no game and stays unread. */
export function parseLink(input: string): ParsedLink | null {
  const raw = linkIn(input);
  if (!raw || /\s/.test(raw)) return null;
  let url: URL;
  try { url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase().replace(/^(www|app|trade)\./, "");
  let segs: string[];
  try { segs = url.pathname.split("/").filter(Boolean).map((s) => decodeURIComponent(s)); } catch { return null; }
  // Polymarket's pages in another language carry it first in the address (polymarket.com/zh/event/<slug>, /es/…, /pt-BR/…): the same bet.
  // Copied from there the link was refused as "doesn't go to a bet" (Dec 27). Only before a kind of page we read, so /us/… or any other
  // two-letter page of theirs is not taken for one.
  if ((host === "polymarket.com" || host === "polymarket.us") && segs.length > 2 && LANGUAGE.test(segs[0]!) && ["event", "market", "sports"].includes(segs[1]!.toLowerCase())) segs = segs.slice(1);
  // The kind of page is read whatever its capitals (Jan 1): a link retyped or pasted in capitals (…/EVENT/…) was refused as "doesn't go
  // to a bet". The bet's own name keeps its letters; whoever looks it up compares without case.
  const [first, ...rest] = segs;
  const kind = first?.toLowerCase();
  if (host === "polymarket.com" && kind === "event" && rest.length) return { venue: "polymarket", parts: rest };
  if (host === "polymarket.com" && kind === "market" && rest.length) return { venue: "polymarket", parts: rest };   // one bet's own address; resolveLink matches its market slug
  if (host === "polymarket.us" && (kind === "event" || kind === "market") && rest.length) return { venue: "polymarket-us", parts: rest };
  const game = kind === "sports" && rest.length >= 2 ? rest[rest.length - 1]! : "";   // the game is the event: its slug is the same in /event/<slug>
  if (GAME_SLUG.test(game) && host === "polymarket.com") return { venue: "polymarket", parts: [game] };
  if (GAME_SLUG.test(game) && host === "polymarket.us") return { venue: "polymarket-us", parts: [game] };
  // Kalshi's older address for the same pages, still shared and still opening there: kalshi.com/events/<ticker> (Jan 1: refused).
  if (host === "kalshi.com" && (kind === "markets" || kind === "events") && rest.length) return { venue: "kalshi", parts: rest };
  return null;
}

/** The longest link the check route takes. */
export const MAX_LINK = 500;
export const LONG_LINK = "That link is too long to read. Open the bet on Kalshi or Polymarket and copy its link.";

/** What to send for a pasted link. Only the address names the bet; what follows "?" or "#" is tracking a share adds, and it can be long.
 *  A link over the limit was refused by the route and the page said "Something went wrong. Try again in a moment.", which trying again
 *  never fixed (Dec 25). Now the tracking is left off; null when the address alone is still too long. */
export function linkToSend(input: string): string | null {
  const q = input.trim();
  if (q.length <= MAX_LINK) return q;
  const bare = linkIn(q).replace(/[?#].*$/, "");
  return bare.length <= MAX_LINK && parseLink(bare) ? bare : null;
}

/** Our own link to a bet, as the Share button copies it: /m/<id>?side=0, and any page of ours with a bet open on it (?m=<id>&side=0).
 *  Pasted into a checker it was refused with "We can only read Kalshi and Polymarket links" (Dec 24). null = not one of ours, or not a bet. */
export function kismetBet(input: string): { m: string; side: 0 | 1 } | null {
  const raw = linkIn(input);
  if (!raw || /\s/.test(raw)) return null;
  let url: URL;
  try { url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || !/^(www\.)?kismetodds\.com$/i.test(url.hostname)) return null;
  let m: string | null;
  try { m = /^\/m\/([^/]+)\/?$/.test(url.pathname) ? decodeURIComponent(url.pathname.split("/")[2]!) : url.searchParams.get("m"); } catch { return null; }
  return m && /^[\w:.-]{1,120}$/.test(m) ? { m, side: url.searchParams.get("side") === "1" ? 1 : 0 } : null;
}

/** The bets in our own link to a parlay, as the Parlay checker's Share button copies it (/check/combo?legs=<id>:<side>,...), as they stand in
 *  the link; lib/check/comboLegs.ts reads them. Pasted back it said "That Kismet link doesn't go to a bet" (Dec 24). null = not one of ours. */
export function kismetParlay(input: string): string | null {
  const raw = linkIn(input);
  if (!raw || /\s/.test(raw)) return null;
  let url: URL;
  try { url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || !/^(www\.)?kismetodds\.com$/i.test(url.hostname) || !/^\/(check\/combo|combos)\/?$/.test(url.pathname)) return null;
  const legs = url.searchParams.get("legs");
  return legs && /^[\w:.,-]{1,4000}$/.test(legs) ? legs : null;
}

/** One of the three sites' own names with nothing after it: kalshi.com, polymarket.com, polymarket.us, kismetodds.com (any sub-domain). */
const BARE_SITE = /^([a-z0-9-]+\.)*(kalshi\.com|polymarket\.(com|us)|kismetodds\.com)\/?$/i;

/** What to say about a pasted link that names no bet we can look up (another site, or a Kalshi/Polymarket page that isn't a bet),
 *  or null for words and for links parseLink reads. Without it such a link was searched as words. */
export function unreadLinkText(input: string): string | null {
  const raw = linkIn(input);
  // BARE_SITE: "kalshi.com" typed on its own (Dec 27). It has no path, so it was searched as words, and the search answered with four
  // unrelated bets (it matches the site every bet is on). It is a link to no bet, and is told so like any other.
  if (!/^(https?:\/\/|www\.)\S+$/i.test(raw) && !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|us|net|org|co|app|io)\/\S+$/i.test(raw) && !BARE_SITE.test(raw)) return null;
  if (parseLink(raw) || kismetBet(raw) || kismetParlay(raw)) return null;
  let host = "";
  try { host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase(); } catch { /* not a real address: the general line */ }
  const site = /(^|\.)kalshi\.com$/.test(host) ? "Kalshi" : /(^|\.)polymarket\.(com|us)$/.test(host) ? "Polymarket" : null;
  if (/(^|\.)kismetodds\.com$/.test(host)) return "That Kismet link doesn't go to a bet. Open the bet and copy its link.";
  return site ? `That ${site} link doesn't go to a bet. Open the bet on ${site} and copy its link.` : "We can only read Kalshi and Polymarket links. Try the team or topic instead.";
}

type Idx = { markets: StoreMarket[]; bySlug: Map<string, StoreMarket[]> };

/** The market the cards use for this link, or null. Prefers the most specific segment (market slug / ticker).
 *  `open`: which bets can still be placed. A link to a whole event (a game, "what will the high be") names none of its bets, and the
 *  first one we hold stood for it. Once that one had closed (the noon line of a day's weather, the first-half bet of a game still on),
 *  the answer was "We couldn't find an open bet at that link" with the event's other bets open (Jan 1). The first open one stands for it. */
export function resolveLink(p: ParsedLink, store: Idx, open?: (m: StoreMarket) => boolean): StoreMarket | null {
  const low = p.parts.map((s) => s.toLowerCase());
  const has = (v: string | null | undefined) => !!v && low.includes(v.toLowerCase());
  if (p.venue === "kalshi") return store.markets.find((m) => has(m.kalshi_matched_ticker ?? m.kalshi_ticker)) ?? null;
  if (p.venue === "polymarket") {
    const specific = store.markets.find((m) => m.venue !== "us" && has(m.market_slug));
    if (specific) return specific;
    const event = (store.bySlug.get(low[0]!) ?? []).filter((m) => m.venue !== "us");
    return (open && event.find(open)) ?? event[0] ?? null;
  }
  // Polymarket US: a US-only market (id "us-…", slug = US event slug) or an international market with a US twin
  return store.markets.find((m) => has(m.us?.slug)) ?? store.markets.find((m) => m.venue === "us" && (has(m.market_slug) || has(m.slug))) ?? null;
}

/** The side a pasted link stands for, when nothing else says (Jan 2). A Kalshi link found through a Polymarket market's matched ticker
 *  names that market's BEST side (lib/data/store.ts venuesOf exposes the ticker only for it): "…-HOU", Houston to win, on a market
 *  listed [Colts, Texans]. The check opened side 0 whatever the link said, so the Texans' link showed the Colts' chance and payout,
 *  under "Your bet: Colts", and used the day's free check on it. Every other link keeps the first side, as before. */
export function linkSide(p: ParsedLink, m: { kalshi_matched_ticker?: string; best: { side_index: number; outcome: string } }): 0 | 1 {
  const t = m.kalshi_matched_ticker?.toLowerCase();
  if (p.venue !== "kalshi" || !t || !p.parts.some((x) => x.toLowerCase() === t)) return 0;
  // The ticker's Yes is the best side, unless the best side is a "No": then the ticker's Yes is the other one (engine/venues.py
  // kalshi_price; the same rule as lib/check/kalshi-price.ts yesSide). A Kalshi link is a link to the ticker's Yes (review, Jan 2).
  const best = m.best.side_index === 1 ? 1 : 0;
  return m.best.outcome.toLowerCase() === "no" ? ((1 - best) as 0 | 1) : best;
}
