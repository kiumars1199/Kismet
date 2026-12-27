// "Check a bet" for Kalshi (Dec 22): a pasted Kalshi link only worked when the same bet was on Polymarket too, and the word search read Polymarket
// only. These find the Kalshi bet itself; a hit opens its own page (/m/kalshi:<ticker>).
import type { Store } from "@/lib/data/store";
import { FilterState } from "@/lib/filters/state";
import { apply } from "@/lib/filters/apply";
import { KALSHI_ID_PREFIX, kalshiPays, kalshiTitle } from "@/lib/kalshiHome";
import { kalshiBetTypes, kalshiSearchRank } from "@/lib/kalshiGame";
import { parse, type ParsedQuery } from "@/lib/search/parse";
import { LINE, spreadAsked, spreadOff, teamWords, wordsOf } from "@/lib/check/spread";
import type { Market, Side, StoreMarket } from "@/lib/types";

export interface CheckHit { id: string; question: string; side_index: 0 | 1; outcome: string; pays: number | null }
export const MAX_HITS = 4;
/** A search written again with a word added must still fit the filter's 120 characters: a long one with "+6.5" in it was an error (Dec 26). */
const fitted = (q: string, more = ""): string => `${q.replace(/\s+/g, " ").trim().slice(0, 120 - more.length)}${more}`;

/** The checker's word search, both sites in one short list.
 *  - "kalshi": a visitor who can open a Kalshi bet's page (signed in, or accounts off): Kalshi first, Polymarket fills the rest.
 *  - "poly": signed out. A Kalshi bet's page needs an account, so the bets that can be checked right here come first. But one place is
 *    always kept for Kalshi's best match: before Dec 24, four Polymarket rows filled the list and the bet shown on the front page
 *    ("Colts at Texans") could not be found by its own team names. */
export function mergeHits(kalshi: CheckHit[], poly: CheckHit[], lead: "kalshi" | "poly"): CheckHit[] {
  if (lead === "kalshi") return [...kalshi, ...poly].slice(0, MAX_HITS);
  const keep = Math.min(1, kalshi.length);
  return [...poly.slice(0, MAX_HITS - keep), ...kalshi].slice(0, MAX_HITS);
}

/** The title already names the side; the right-hand word names the site. */
const hit = (m: Market, s: Side): CheckHit => ({ id: m.id, question: kalshiTitle(m.question, s.outcome), side_index: s.side_index, outcome: "Kalshi", pays: kalshiPays(s.ask, m.fee_mult) });
const unique = (hits: CheckHit[]) => { const seen = new Set<string>(); return hits.filter((h) => h.pays !== null && !seen.has(h.question) && !!seen.add(h.question)).slice(0, MAX_HITS); };

/** A Kalshi link's bets: the one its ticker names, else the event's own bets (each team's "to win"), most likely first. */
export function kalshiLinkHits(ks: Store, parts: string[]): CheckHit[] {
  const ids = parts.map((p) => `${KALSHI_ID_PREFIX}${p.toUpperCase()}`);
  for (const id of ids) {
    const m = ks.byId.get(id);
    if (m) return unique([hit(m, m.sides[0]!)]);
  }
  const of = ks.markets.filter((m) => ids.includes(m.event_id));
  return unique(of.map((m) => hit(m, m.sides[0]!)).sort((a, b) => (a.pays ?? Infinity) - (b.pays ?? Infinity)));
}

/** The Kalshi list for a lookup that must answer fast: a fresh server is still building it (seconds), so after `ms` go on without it. */
export const kalshiSoon = async (load: Promise<Store | undefined>, ms = 600): Promise<Store | undefined> => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([load.catch(() => undefined), new Promise<undefined>((r) => { t = setTimeout(() => r(undefined), ms); })]).finally(() => clearTimeout(t));
};

/** The side of a bet the words ask for. The likelier side was offered, so "joe burrow" gave "Joe Burrow not to score the first touchdown, 1.04x",
 *  "taylor over 80 yards" gave "79 or fewer", and "Utah" gave "Utah not to win", the favourite's bet a second time in worse words (Dec 24, Dec 26).
 *  Kalshi's Yes is the thing happening, which is what people type; "under", "not" and the like ask for No. A game's total has no such side: without
 *  "over" or "under" it stays the likelier one. A search for a payout, a chance or a side keeps the side that has it. */
const ASKS_NO = /\b(?:under|below|not|no(?!\.? ?\d|(?: rate)? (?:change|move))|fewer|less|lose|loses|won[’']?t|doesn[’']?t)\b|\bu ?\d/i, ASKS_YES = /\b(?:over|above|more|at least)\b|\bo ?\d|\d\+/i;
/** 1 = No, 0 = Yes, undefined = the words don't say. */
export const askedIndex = (q: string): 0 | 1 | undefined => (ASKS_NO.test(q) ? 1 : ASKS_YES.test(q) ? 0 : undefined);
const sideAsked = (m: Market, s: Side, q: string, p: ParsedQuery): Side => {
  if (p.side || p.pays || p.chance || p.price) return s;
  const asked = askedIndex(q);
  if (asked === undefined && kalshiBetTypes(m).includes("totals")) return s;
  const want = m.sides[asked ?? 0];
  return want && kalshiPays(want.ask) !== null ? want : s;
};

/** "will the colts win", "colts beat bengals", "colts lose to bengals", "colts won't win", "colts to cover": who wins, said about one team. The likelier
 *  team's bet came first whoever was named, and "lose" or "upset" found nothing (Dec 26). `only`: nothing else fits ("lose", "won't").
 *  undefined = no such words, more than one team before them ("bengals colts ml"), or something else after ("colts win super bowl"). */
const WHO = new RegExp(String.raw`^(.+?)\s+(?:(?<not>(?:will not|won[’']?t|not|doesn[’']?t|don[’']?t)\s+(?:to\s+)?(?:win|beat))|(?<beat>(?:to\s+)?(?:beats?|beating|defeats?|defeating|upsets?|upsetting|wins?\s+(?:over|against))|over)|(?<lose>(?:to\s+)?(?:loses?|losing)(?:\s+(?:to|against))?)|(?<cover>(?:to\s+)?covers?(?:\s+the\s+spread)?)|(?<win>(?:to\s+)?(?:wins?|winning)(?:\s+outright)?|outright|ml|m/l|money\s?line))(?:\s+(.*))?$`, "i");
export function winSides(ks: Store, q: string, tz?: string): { bets: { market: StoreMarket; side: Side }[]; only: boolean } | undefined {
  const m = WHO.exec(q.replace(/[?!.]+$/, "").trim());
  if (!m) return undefined;
  const read = (s: string) => parse(s, { cities: ks.search.cities, tz }), { not, beat, lose, cover } = m.groups!, after = read(m[7] ?? "");
  const named = wordsOf(read(m[1]!).text.join(" ")), near = named.at(-1);
  if (!near || after.periods || (after.text.length > 0) !== !!beat && !(lose || not)) return undefined;
  const f = FilterState.parse({ q: fitted(`${m[1]} ${m[7] ?? ""}`, cover ? " spread" : " moneyline"), tz, view: "markets", group_by_event: false, page_size: 200 });
  const bets: { market: StoreMarket; side: Side }[] = [];
  for (const { market } of apply(ks, f, undefined, undefined, { quick: true }).rows) {
    const team = cover ? /^(.+?) wins? by /i.exec(market.sides[0]!.outcome)?.[1] : market.sides[0]!.outcome;
    if (!team || kalshiSearchRank(market) !== (cover ? 1 : 2) || /^(?:tie|draw)$/i.test(team)) continue;
    const { own, game, all } = teamWords(market, team), on = own.has(near);
    if (!on && !all.has(near)) continue;
    const both = (w: string) => game.filter((x) => x === w).length > 1;
    if (both(near)) return undefined;   // "new york win": both are
    if (named.some((w) => own.has(w) && !both(w)) && named.some((w) => all.has(w) && !own.has(w) && !both(w))) return undefined;   // "bengals colts ml": two teams
    if (on === !!lose) continue;
    const side = market.sides[not ? 1 : 0];
    if (side && kalshiPays(side.ask) !== null) bets.push({ market, side });
  }
  if (cover) bets.sort((a, b) => Math.abs((a.side.ask ?? 0) - 0.5) - Math.abs((b.side.ask ?? 0) - 0.5));   // the game's main line is the one near even
  return bets.length ? { bets, only: !!(lose || not) } : undefined;
}

const NUMBER = /(?:^|\s)(?:(over|under|o|u)\s?)?(\d{1,3}(?:\.\d)?)(\+| or more)?(?=\s|$)/gi;
/** Kalshi sells totals and players' numbers in steps (223.5, 225.5; 20+, 25+), a sportsbook at any number: "blazers wizards over 224.5" found
 *  nothing (Dec 26). When the number typed has no bet, the nearest ones do, on the side typed. A game's own total comes before its players'. */
export function nearSides(ks: Store, q: string, tz?: string): { market: StoreMarket; side: Side }[] {
  const found = [...q.matchAll(NUMBER)], m = found[0];
  if (!m || found.length > 1) return [];
  const way = m[1]?.toLowerCase()[0] ?? (/\bunder\b/i.test(q) ? "u" : /\bover\b/i.test(q) ? "o" : ""), x = Number(m[2]);
  // "over 225" is 226 and up, "25 points" and "25+" are 25 and up, "under 225" is 224 and down
  const n = Number.isInteger(x) ? (way === "o" && !m[3] ? x + 0.5 : x - 0.5) : x;
  const rest = `${q.slice(0, m.index)} ${way === "o" ? "over" : way === "u" ? "under" : ""} ${q.slice(m.index + m[0].length)}`.replace(/\b(over|under)\b(?=.*\b\1\b)/gi, " ");
  const p = parse(rest, { cities: ks.search.cities, tz }), typed = wordsOf(p.text.join(" ")).filter((w) => w !== "over" && w !== "under");
  if (!typed.length) return [];
  const f = FilterState.parse({ q: fitted(rest), tz, view: "markets", group_by_event: false, page_size: 200 });
  const near: { market: StoreMarket; side: Side; off: number; total: boolean }[] = [];
  for (const { market, side } of apply(ks, f, undefined, undefined, { quick: true }).rows) {
    const label = market.sides[0]!.outcome, line = /^(.*?)\b(?:over (\d+(?:\.\d+)?)|(\d+)\+)/i.exec(label);
    if (!line || /\bwins? by\b/i.test(label) || !market.starts_at) continue;
    const at = line[2] ? Number(line[2]) : Number(line[3]) - 0.5, off = Math.abs(at - n);
    if (off > Math.max(3, n * 0.15)) continue;
    // one team's total is only for that team: "colts over 23.5" is not the Bengals' 24.5
    if (/: team total$/i.test(market.question)) { const { own } = teamWords(market, line[1]!); if (!typed.some((w) => own.has(w))) continue; }
    near.push({ market, side: sideAsked(market, side, `${rest} ${way === "u" ? "under" : ""}`, p), off, total: kalshiSearchRank(market) === 1 });
  }
  return near.sort((a, b) => Number(b.total) - Number(a.total) || a.off - b.off);
}

/** Kalshi sells a spread as "James Madison wins by over 6.5". So a team's −6.5 is Yes on its own bet, and its +6.5 (it wins, or loses by less) is No on
 *  the other team's: "jmu +6.5" offered "James Madison to win by 7 or more", the opposite kind of bet (Dec 26). The line typed comes first, then the
 *  nearest ones. undefined = no spread was typed, or not clear on which team. */
export function spreadSides(ks: Store, q: string, tz?: string): { market: StoreMarket; side: Side }[] | undefined {
  const ask = spreadAsked(q, (x) => parse(x, { cities: ks.search.cities, tz }));
  if (!ask) return undefined;
  const f = FilterState.parse({ q: fitted(ask.rest, " spread"), tz, view: "markets", group_by_event: false, page_size: 200 });
  const found: { market: StoreMarket; side: Side; off: number }[] = [];
  for (const { market } of apply(ks, f, undefined, undefined, { quick: true }).rows) {
    const off = spreadOff(market, market.sides[0]!.outcome, ask);
    if (off === "either") return undefined;
    if (off === undefined) continue;
    const side = market.sides[ask.gives ? 0 : 1];
    if (side) found.push({ market, side, off });
  }
  return found.length ? found.sort((a, b) => a.off - b.off) : undefined;
}

/** "saints -3" when Kalshi has no spread on that game: the game itself. The 3 was looked for in every bet, and offered "Arizona to score 35 or fewer
 *  points" (Dec 26). The search as typed when it has no spread in it. */
export const withoutLine = (q: string): string => q.replace(LINE, " ").trim() || q;

/** The Kalshi bets these words find, on the side they ask for. Words that name no bet ("nfl today", "tonights games") list who wins each game first,
 *  the most traded ones: they came in ticker order, so first-touchdown bets on players nobody typed filled the list (Dec 26). */
export function kalshiWordHits(ks: Store, typed: string, { tz }: { tz?: string } = {}): CheckHit[] {
  const spread = unique((spreadSides(ks, typed, tz) ?? []).map((x) => hit(x.market, x.side)));
  if (spread.length) return spread;
  const q = withoutLine(typed);
  const who = winSides(ks, q, tz), asked = (who?.bets ?? []).map((x) => hit(x.market, x.side));
  if (who?.only) return unique(asked);
  const p = parse(q, { cities: ks.search.cities, tz });
  const open = !p.text.length && !p.sort;
  const f = FilterState.parse({ q, tz, view: "markets", group_by_event: false, page_size: open ? 200 : 12, ...(open ? { sort: { key: "volume", dir: "desc" } } : {}) });
  const { rows } = apply(ks, f, undefined, undefined, { quick: true });
  if (open) rows.sort((a, b) => kalshiSearchRank(b.market) - kalshiSearchRank(a.market));
  const hits = rows.map((r) => hit(r.market, sideAsked(r.market, r.side, q, p)));
  const twice = (h: CheckHit) => Number(/ not to win$/.test(h.question));   // "favorites tonight": the other team's own bet says the same, in better words
  const list = unique([...asked, ...hits.sort((a, b) => twice(a) - twice(b))]);
  return list.length ? list : unique(nearSides(ks, q, tz).map((x) => hit(x.market, x.side)));
}
