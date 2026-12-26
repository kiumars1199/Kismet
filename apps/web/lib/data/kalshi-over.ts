// Dec 26: once a Kalshi bet was over it left the crawl, and every link to it (a settled bet in My bets, a saved one in My list, a "bet is decided"
// alert) opened "404 This page doesn't exist". Its page now asks Kalshi about that one bet and says how it ended. Server only.
import { KALSHI_ID_PREFIX } from "@/lib/kalshiHome";
import { kalshiBase, liveQuotesOn } from "./kalshi-live";

/** `name`: Kalshi's own title for it, with the Yes side's label when the title doesn't have it. `result`: null = closed, not final yet; "open" = Kalshi
 *  still sells it, only Kismet doesn't list it. `yesPaid`: no winner, and what each Yes contract got (0-1). */
export interface OverBet { ticker: string; name: string; result: "yes" | "no" | "none" | "open" | null; yesPaid?: number }

const WAIT_MS = 4_000, MAX_HELD = 500, AGAIN_MS = 60_000;
const held = new Map<string, { bet: OverBet; until: number }>();
export const _resetOver = () => held.clear();

const text = (x: unknown) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim() : "");

export function overBetOf(ticker: string, m: Record<string, unknown>): OverBet | null {
  const title = text(m.title), label = text(m.yes_sub_title);
  if (!title) return null;
  const name = label && !/^(yes|no)$/i.test(label) && !title.toLowerCase().includes(label.toLowerCase()) ? `${title}: ${label}` : title;
  if (m.status === "active") return { ticker, name, result: "open" };
  // "determined" can still be amended or disputed (lib/settle.ts): not final
  if (m.status !== "finalized" && m.status !== "settled") return { ticker, name, result: null };
  if (m.result === "yes" || m.result === "no") return { ticker, name, result: m.result };
  const paid = Number.parseFloat(text(m.settlement_value_dollars));
  return { ticker, name, result: "none", ...(paid >= 0 && paid <= 1 ? { yesPaid: paid } : {}) };
}

/** What Kalshi says about a bet Kismet doesn't list; null: no such bet, or no answer. `allow`: the caller's rate limit, asked before a real request. */
export async function overBet(id: string, allow: () => Promise<boolean>, now = Date.now()): Promise<OverBet | null> {
  const ticker = id.slice(KALSHI_ID_PREFIX.length);
  if (!id.startsWith(KALSHI_ID_PREFIX) || !/^\w[\w.-]{0,79}$/.test(ticker) || !liveQuotesOn()) return null;
  const hit = held.get(ticker);
  if (hit && hit.until > now) return hit.bet;
  if (!(await allow())) return null;
  try {
    const res = await fetch(`${kalshiBase()}/markets/${encodeURIComponent(ticker)}`, { cache: "no-store", signal: AbortSignal.timeout(WAIT_MS) });
    if (!res.ok) return null;
    const { market } = (await res.json()) as { market?: Record<string, unknown> };
    const bet = market ? overBetOf(ticker, market) : null;
    if (bet) {
      if (held.size >= MAX_HELD) held.clear();
      held.set(ticker, { bet, until: bet.result === null || bet.result === "open" ? now + AGAIN_MS : Infinity });   // a final result never changes
    }
    return bet;
  } catch { return null; }
}
