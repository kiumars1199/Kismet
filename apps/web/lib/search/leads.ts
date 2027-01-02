// Which bets a bare name should begin with, when the words alone can't tell (Jan 2). Reaches the browser (lib/filters/apply.ts): small, and no lists of teams.
import type { StoreMarket } from "@/lib/types";

/** Cities with teams in the big leagues and a daily temperature bet. Typed alone they listed the weather and nothing else: "chicago" had no Bears, Bulls or
 *  Blackhawks. "Chicago weather" is still the weather. */
export const TEAM_CITY = /^(?:atlanta|boston|chicago|cleveland|dallas|denver|detroit|houston|indianapolis|los angeles|miami|minneapolis|minnesota|new orleans|philadelphia|phoenix|san francisco|seattle|toronto|washington)$/;
const PRO = new Set(["nba", "nfl", "nhl", "mlb"]);
/** In a club's name without being it: "Liverpool FC", "RCD Espanyol de Barcelona". */
const CLUB = /^(?:a?fc|[ac]f|[as]c|ac|as|ss[cd]?|rcd?|cd|ud|sv|vfl|vfb|fk|de|cfc|club)$/;
const core = (s: string): string[] => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").split(/[^\p{L}\p{N}]+/u).filter((w) => w && !CLUB.test(w));

/** 2: the club typed to win its game; 1: another club with that word in its name ("barcelona" is also in Espanyol's). Soccer's alone: a game there is three bets with
 *  long titles, so "liverpool" began with three spreads and "barca" had who wins nowhere near the top. */
export function clubWins(m: Pick<StoreMarket, "question" | "market_type" | "niche">, text: string): 0 | 1 | 2 {
  const team = m.niche === "soccer" && m.market_type === "moneyline" ? /^Will (.+) win on \d{4}-\d\d-\d\d\?$/.exec(m.question)?.[1] : undefined, typed = core(text);
  if (!team || !typed.length) return 0;
  const own = core(team);
  return typed.every((w) => own.includes(w)) ? (own.length === typed.length ? 2 : 1) : 0;
}

/** For a city typed alone: its big-league teams' games, who wins first, then its other sports, then the rest. */
export const cityPlace = (m: Pick<StoreMarket, "category" | "niche" | "market_type" | "event">): number =>
  m.category !== "sports" ? 0 : !PRO.has(m.niche) ? 1 : m.market_type === "moneyline" && / vs\.? /.test(m.event ?? "") ? 3 : 2;
