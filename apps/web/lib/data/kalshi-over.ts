// Dec 26: once a Kalshi bet was over it left the crawl, and every link to it (a settled bet in My bets, a saved one in My list, a "bet is decided"
// alert) opened "404 This page doesn't exist". Its page now asks Kalshi about that one bet and says how it ended. Server only.
import { KALSHI_ID_PREFIX, kalshiTitle } from "@/lib/kalshiHome";
import { plainTeams } from "@/lib/kalshiTeams";
import { kalshiBase, liveQuotesOn } from "./kalshi-live";

/** `names`: each side as Kismet named it while it was open ("Cincinnati to beat Baltimore"). `result`: null = closed, not final yet; "open" = Kalshi
 *  still sells it, only Kismet doesn't list it. `yesPaid`: no winner, and what each Yes contract got (0-1). */
export interface OverBet { ticker: string; names: readonly [string, string]; result: "yes" | "no" | "none" | "open" | null; yesPaid?: number }

/** The site didn't answer, was too busy, or we ask too often: the bet may well exist. Its page then said "404 This page doesn't exist" (Jan 2). */
export const NO_ANSWER = "no answer";
/** Said "no such bet", as opposed to busy (429), refusing or down. */
export const noSuch = (status: number) => status === 400 || status === 404 || status === 422;

const WAIT_MS = 4_000, MAX_HELD = 500, AGAIN_MS = 60_000;
const held = new Map<string, { bet: OverBet; until: number }>();
export const _resetOver = () => held.clear();

const text = (x: unknown) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim() : "");

/** The names come from Kalshi's title for the event, as the crawl's do. The bet's own title leaves out the game: "Cincinnati wins", and "Full Game:
 *  Over 203.5 points scored" for every game there is (Dec 31). Without the event's title it is all there is, minus Kalshi's ** marks. */
function namesOf(ticker: string, m: Record<string, unknown>, event: string): [string, string] | null {
  const title = text(m.title).replace(/\*\*/g, ""), raw = text(m.yes_sub_title);
  if (event) {
    const q = plainTeams(event, ticker), label = plainTeams(raw, ticker);
    return [kalshiTitle(q, label || "Yes"), kalshiTitle(q, label ? `Not ${label}` : "No")];
  }
  if (!title) return null;
  const name = raw && !/^(yes|no)$/i.test(raw) && !title.toLowerCase().includes(raw.toLowerCase()) ? `${title}: ${raw}` : title;
  return [name, `${name}: No`];
}

/** `event`: Kalshi's answer about the event, when it came and is this bet's. */
export function overBetOf(ticker: string, m: Record<string, unknown>, event?: Record<string, unknown> | null): OverBet | null {
  const names = namesOf(ticker, m, event && event.event_ticker === m.event_ticker ? text(event.title) : "");
  if (!names) return null;
  if (m.status === "active") return { ticker, names, result: "open" };
  // "determined" can still be amended or disputed (lib/settle.ts): not final
  if (m.status !== "finalized" && m.status !== "settled") return { ticker, names, result: null };
  if (m.result === "yes" || m.result === "no") return { ticker, names, result: m.result };
  const paid = Number.parseFloat(text(m.settlement_value_dollars));
  return { ticker, names, result: "none", ...(paid >= 0 && paid <= 1 ? { yesPaid: paid } : {}) };
}

async function ask(path: string, key: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(`${kalshiBase()}/${path}`, { cache: "no-store", signal: AbortSignal.timeout(WAIT_MS) });
  if (!res.ok && !noSuch(res.status)) throw new Error(`Kalshi answered ${res.status}`);
  return res.ok ? ((await res.json()) as Record<string, Record<string, unknown> | undefined>)[key] ?? null : null;
}

/** What Kalshi says about a bet Kismet doesn't list; null: no such bet. `allow`: the caller's rate limit, asked before a real request. */
export async function overBet(id: string, allow: () => Promise<boolean>, now = Date.now()): Promise<OverBet | typeof NO_ANSWER | null> {
  const ticker = id.slice(KALSHI_ID_PREFIX.length);
  if (!id.startsWith(KALSHI_ID_PREFIX) || !/^\w[\w.-]{0,79}$/.test(ticker) || !liveQuotesOn()) return null;
  const hit = held.get(ticker);
  if (hit && hit.until > now) return hit.bet;
  if (!(await allow())) return NO_ANSWER;
  try {
    const market = await ask(`markets/${encodeURIComponent(ticker)}`, "market");
    // by the ticker Kalshi gives: it can't be read from the bet's own (a player's points end in two parts, "-CHITJONES30-10")
    const event = market?.event_ticker ? await ask(`events/${encodeURIComponent(String(market.event_ticker))}`, "event").catch(() => null) : null;
    const bet = market ? overBetOf(ticker, market, event) : null;
    if (bet) {
      if (held.size >= MAX_HELD) held.clear();
      held.set(ticker, { bet, until: bet.result === null || bet.result === "open" || !event ? now + AGAIN_MS : Infinity });   // a final result never changes; without the event its name is Kalshi's short one: ask again
    }
    return bet;
  } catch { return NO_ANSWER; }
}
