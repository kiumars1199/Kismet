// Dec 26: the page of a Polymarket bet Kismet no longer lists was "404 This page doesn't exist", also from My bets, an alert and a link a friend
// shared. It now asks Polymarket about that one bet and says how it ended, as a Kalshi bet's page does (kalshi-over.ts). Server only.
import { arr, gammaResult } from "@/lib/settle";
import { NO_ANSWER, noSuch } from "./kalshi-over";

const GAMMA = "https://gamma-api.polymarket.com";
const WAIT_MS = 4_000, MAX_HELD = 500, AGAIN_MS = 60_000;

/** `state`: "open" = Polymarket still sells it, only Kismet doesn't list it; "closed" = no final result yet; "over" = final, `win` null: no winner. */
export interface PolyOver { id: string; name: string; outcomes: string[]; state: "open" | "closed" | "over"; win: 0 | 1 | null }

const held = new Map<string, { bet: PolyOver; until: number }>();
export const _resetPolyOver = () => held.clear();

export function polyOverOf(id: string, m: Record<string, unknown>): PolyOver | null {
  const name = typeof m.question === "string" ? m.question.replace(/\s+/g, " ").trim() : "";
  const outcomes = arr(m.outcomes);
  if (!name || outcomes.length !== 2) return null;
  const { resolved, win } = gammaResult(m);
  return { id, name, outcomes, state: resolved ? "over" : m.closed === true ? "closed" : "open", win };
}

/** null: no such bet. `allow`: the caller's rate limit, asked before a real request. */
export async function polyOver(id: string, allow: () => Promise<boolean>, now = Date.now()): Promise<PolyOver | typeof NO_ANSWER | null> {
  if (!/^\d{1,12}$/.test(id) || process.env.DATA_CLOCK === "scan") return null;   // a frozen test scan never asks a real site
  const hit = held.get(id);
  if (hit && hit.until > now) return hit.bet;
  if (!(await allow())) return NO_ANSWER;
  try {
    const res = await fetch(`${GAMMA}/markets/${id}`, { cache: "no-store", signal: AbortSignal.timeout(WAIT_MS) });
    if (!res.ok) return noSuch(res.status) ? null : NO_ANSWER;
    const bet = polyOverOf(id, (await res.json()) as Record<string, unknown>);
    if (bet) {
      if (held.size >= MAX_HELD) held.clear();
      held.set(id, { bet, until: bet.state === "over" ? Infinity : now + AGAIN_MS });   // a final result never changes
    }
    return bet;
  } catch { return NO_ANSWER; }
}
