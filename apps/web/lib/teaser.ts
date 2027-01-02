// T-276: what a signed-out visitor may see of one market or event: title, category, closing time. Nothing from the
// model (no verdict, edge, win chance, price or return), so /m/* and /event/* stay indexable without leaking it.
import "server-only";
import { cleanEventLine } from "@/lib/format";
import { getKalshiIndex, getStoreFor } from "@/lib/data/store";
import { indexedEventTeaser, indexedMarketTeaser } from "@/lib/data/teasers";
import { isKalshiId } from "@/lib/data/kalshi-detail";
import { getKalshiBet } from "@/lib/data/kalshi-home";
import { fullTitle } from "@/lib/card";
import type { Market, Side } from "@/lib/types";
import { kalshiTickerOf, kalshiTitle } from "@/lib/kalshiHome";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { TAXONOMY } from "@/lib/taxonomy";
import { FREE_BETS_PHRASE } from "@/lib/entitlements";

export interface Teaser { kind: "market" | "event"; id: string; title: string; event?: string; category: string; closes_at: number | null; markets?: number;
  /** Walk-through 1: the market's own price (side 0 mid, 0..1) and that side's name. Public, not model output; markets only. */
  price?: number | null; price_outcome?: string;
  /** the event as the site writes it, for naming a side (onSide) */ game?: string;
  /** the side this teaser is named and priced for, once onSide has named one (absent: the first side, as the file keeps it) */ on_side?: 0 | 1 }

const label = (c: string) => TAXONOMY[c]?.label ?? (c ? c[0]!.toUpperCase() + c.slice(1) : "Other");

export { cleanEventLine } from "@/lib/format";   // client-safe home: lib/format.ts

/** The other side's name, from the only two things the teaser file keeps: side 0's name and the question. undefined = it can't be told. */
export function otherOutcome(question: string, event: string, first: string): string | undefined {
  const pair = ({ yes: "No", over: "Under", odd: "Even", up: "Down" } as Record<string, string>)[first.toLowerCase()];
  if (pair) return pair;
  for (const text of [question, cleanEventLine(event)]) {
    const g = /^(?:.*?: )?(.+?) vs\.? (.+?)(?:: .*)?$/i.exec(text);
    if (g && g[1] !== g[2]) { if (g[1] === first) return g[2]; if (g[2] === first) return g[1]; }
  }
  return undefined;
}
/** The teaser of a link that carries a side: named as that bet. A shared "Ravens to beat Bengals" came up as "Ravens vs. Bengals" (Dec 31), never saying
 *  which team. The side is the link's own; nothing here says which one Kismet would list. */
export function onSide(t: Teaser, side: 0 | 1 | null): Teaser {
  const outcome = side === null || !t.price_outcome ? undefined : side === 0 ? t.price_outcome : otherOutcome(t.title, t.game ?? "", t.price_outcome);
  if (!outcome || side === null) return t;
  return { ...t, title: fullTitle({ question: t.title, event: t.game ?? "", category: "", niche: "", market_type: "" } as unknown as Market, { outcome, side_index: side } as Side),
    price: side === 1 && typeof t.price === "number" ? 1 - t.price : t.price, price_outcome: outcome, on_side: side };
}

/** Only these keys ever leave this module. The compact teasers.json (lib/data/teasers.ts) answers first: a cold instance then
 *  reads a few hundred KB instead of parsing the whole store. null = its scan has no such market (a finished bet).
 *  Anything it can't answer falls through to the store. */
export async function marketTeaser(id: string): Promise<Teaser | null> {
  const t = await indexedMarketTeaser(id).catch(() => undefined);
  if (t === null) return null;
  if (t) return teaserOf(t.id, t.question, t.event, t.category, t.closes_at, t.price, t.price_outcome);
  const store = await getStoreFor("free");
  const m = store.flagsById.get(id) ?? store.byId.get(id);
  if (!m) return null;
  return teaserOf(m.id, m.question, m.event, m.category, m.closes_at ?? null, typeof m.sides?.[0]?.mid === "number" ? m.sides[0].mid : null, m.sides?.[0]?.outcome);
}

function teaserOf(id: string, question: string, event: string, category: string, closes_at: number | null, price: number | null, price_outcome: string | undefined): Teaser {
  return { kind: "market", id, title: question, event: cleanEventLine(event) !== question ? cleanEventLine(event) : undefined, category: label(category), closes_at, price, price_outcome, game: event };
}

/** /signup?next=/m/<id>: the bet's title, read from the store by id (never from the URL). null = not a market link or unknown id. */
export async function signupBetTitle(next: string): Promise<string | null> {
  const id = /^\/m\/([^/?#]+)/.exec(next)?.[1];
  if (!id) return null;
  let decoded: string;
  try { decoded = decodeURIComponent(id); } catch { return null; }
  const side = /[?&]side=([01])(?:&|#|$)/.exec(next)?.[1];
  if (isKalshiId(decoded)) return kalshiBetTitle(decoded, side).catch(() => null);
  const t = await marketTeaser(decoded).catch(() => null);
  return t ? onSide(t, side === "0" ? 0 : side === "1" ? 1 : null).title : null;
}

/** /signup?next=/m/kalshi:<ticker> for a bet Kalshi's open list does not have (Jan 2): a finished game, or a link with a character lost
 *  in a chat. The page said "Sign up free to see this bet: its chance, its price and what it pays". After the whole sign-up a finished
 *  game shows how it ended (no chance, price or payout to see), and a ticker Kalshi does not know shows "This page doesn't exist".
 *  true only when the open list is loaded and the ticker is not in it; anything we cannot tell (Kalshi data off, the list not loaded,
 *  a lookup that failed) is false. One known gap: while only the short fallback list is loaded, an open bet outside it reads as gone;
 *  the line says "isn't open any more, or its link is incomplete", and the sign-up still leads to the bet. */
export async function signupBetGone(next: string): Promise<boolean> {
  const id = /^\/m\/([^/?#]+)/.exec(next)?.[1];
  if (!id) return false;
  let decoded: string;
  try { decoded = decodeURIComponent(id); } catch { return false; }
  if (!isKalshiId(decoded) || !kalshiDataEnabled()) return false;
  const ix = await getKalshiIndex().catch(() => null);
  if (!ix || !ix.rows.length) return false;
  const ticker = kalshiTickerOf({ id: decoded });
  return !ix.rows.some((r) => r[0] === ticker);
}

/** A Kalshi bet ("kalshi:<ticker>") by id: its title, worded as the list and the search word it ("Colts at Texans: Houston to win").
 *  Before Dec 24 the sign-up page a signed-out visitor reaches from a Kalshi bet said only "this bet". The title is public (the
 *  signed-out search shows it); nothing else about the bet leaves here. null: switch off, no data, or no such open bet. */
async function kalshiBetTitle(id: string, side: string | undefined): Promise<string | null> {
  const m = (await getKalshiBet(await getStoreFor("free"), id))?.market;
  if (!m) return null;
  const s = m.sides[side === "1" ? 1 : side === "0" ? 0 : m.best?.side_index === 1 ? 1 : 0];
  return s ? kalshiTitle(m.question, s.outcome) : null;
}

export async function eventTeaser(id: string): Promise<Teaser | null> {
  const t = await indexedEventTeaser(id).catch(() => undefined);
  if (t === null) return null;
  if (t) return { kind: "event", id, title: cleanEventLine(t.event), category: label(t.category), closes_at: t.closes_at, markets: t.markets };
  const store = await getStoreFor("free");
  const ms = store.byEvent.get(id);
  if (!ms?.length) return null;
  const closes = ms.map((m) => m.closes_at).filter((t): t is number => typeof t === "number").sort((a, b) => a - b);
  return { kind: "event", id, title: cleanEventLine(ms[0]!.event), category: label(ms[0]!.category), closes_at: closes[0] ?? null, markets: ms.length };
}

// "Kismet has a verdict on this market": most bets are ones we don't rate (Dec 31)
export const TEASER_LINE = "Kismet shows the chance to win and what it pays. Sign up free to see both.";
export const TEASER_DESCRIPTION = `${TEASER_LINE} Market analytics, not financial advice.`;

/** /signup's title and description. Plain /signup (and its ready-made twin): the general ones. */
export const SIGNUP_METADATA = { title: "Sign up free", description: `Create a free Kismet account with Google or an email and password. See ${FREE_BETS_PHRASE}, free. No card needed.`, alternates: { canonical: "/signup" } };
/** /signup?invited=1, where a friend's invite link (/invite/<code>) lands, and so the card a chat app draws when that link is pasted. It
 *  read "Sign up free · Kismet" (Dec 25): nothing about a friend, or about what Kismet is. The same page as /signup, so never indexed. */
export const INVITED_METADATA = {
  title: { absolute: "A friend invited you to Kismet" },
  description: `Kismet shows today's bets most likely to win, with each one's chance and what $10 pays. See ${FREE_BETS_PHRASE}, free. No card needed.`,
  robots: { index: false } as const, alternates: { canonical: "/signup" },
};
export const SIGNUP_BET_DESCRIPTION = "Sign up free to see this bet: its chance, its price and what it pays. Market analytics, not financial advice. 18+.";
/** /signup?next=/m/<id>: a shared bet link opened signed out ends here, and so does the link preview a chat app draws for it. It read
 *  "Sign up free · Kismet" (Dec 24); it now carries the bet's title. Same lookup as the page (by id, never from the URL); never indexed. */
export async function signupMetadata(next: string, invited = false): Promise<{ title: string | { absolute: string }; description: string; robots?: { index: false }; alternates?: { canonical: string } }> {
  const bet = await signupBetTitle(next).catch(() => null);
  if (bet) return { title: bet, description: SIGNUP_BET_DESCRIPTION, robots: { index: false } };
  return invited ? INVITED_METADATA : SIGNUP_METADATA;
}
