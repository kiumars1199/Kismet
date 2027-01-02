import { twoWinners } from "@/lib/check/onlyOneWins";
import type { JournalEntry } from "@/lib/repo/types";

type Bet = Pick<JournalEntry, "market_id" | "side_index" | "question" | "outcome" | "shares">;
type Side = { legs: Parameters<typeof twoWinners>[0]; id: string; side: 0 | 1; back: number };

const canBoth = (a: Side, b: Side) => a.id !== b.id && !twoWinners([...a.legs, ...b.legs]);

/** The most these sides can bring back together. */
function best(sides: readonly Side[]): number {
  const [s, ...rest] = sides;
  return s ? Math.max(s.back + best(rest.filter((x) => canBoth(s, x))), best(rest)) : 0;
}

/** More than this many sides of one event that stand in each other's way: no amount is given rather than keeping the page waiting. */
const MANY = 14;

/** What open bets bring back at best, and whether they can all win. Jan 2: My bets said "$44.76 back if they all win" over both sides of one game, and the
 *  same over two champions of one season. `back` is null when that is too much to work out. */
export function mostBack(rows: readonly Bet[]): { back: number | null; all: boolean } {
  const sides = new Map<string, Side>();
  for (const r of rows) {
    const key = `${r.market_id}|${r.side_index}`, had = sides.get(key);
    if (had) had.back += r.shares;
    else sides.set(key, { id: r.market_id, side: r.side_index, back: r.shares, legs: [{ marketId: r.market_id, side: r.side_index, event: r.question ?? "", outcome: r.outcome ?? undefined }] });
  }
  // only bets on one game or one season can stand in each other's way: a Kalshi ticker's middle part ("27JAN03LVARI"), else the bet itself
  const groups = new Map<string, Side[]>();
  for (const s of sides.values()) {
    const key = s.id.startsWith("kalshi:") ? (s.id.split("-")[1] ?? s.id) : s.id;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  let back: number | null = 0, all = true;
  for (const g of groups.values()) {
    const tied = g.filter((a) => g.some((b) => a !== b && !canBoth(a, b)));
    const free = g.reduce((sum, s) => (tied.includes(s) ? sum : sum + s.back), 0);
    if (tied.length) all = false;
    if (back !== null) back = tied.length > MANY ? null : back + free + best(tied);
  }
  return { back, all };
}
