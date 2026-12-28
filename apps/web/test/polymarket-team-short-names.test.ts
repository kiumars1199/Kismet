// Polymarket writes "76ers vs. Nets". What fans type for a team ("sixers", "bucs", "mavs") found its Kalshi bets and no Polymarket one (Dec 28).
import { expect, it } from "vitest";
import { indexFromPmFile, searchUnpriced } from "@/lib/data/polymarket-index";
import { KALSHI_TEAMS, shortNames } from "@/lib/kalshiTeams";
import { buildSearch } from "@/lib/search/index";
import { parse } from "@/lib/search/parse";

const NOW = 1_800_000_000;
const TITLES = ["76ers vs. Nets", "49ers vs. Vikings", "Buccaneers vs. Falcons", "Timberwolves vs. Warriors", "Wolves vs. Everton", "Golden Knights vs. Lightning", "Map 3 Rounds: Inner Circle Esports", "Will Tottenham win on Saturday?"];
const WANT: [string, number[]][] = [["sixers", [0]], ["Sixers nets", [0]], ["76ers", [0]], ["niners", [1]], ["vikes", [1]], ["bucs", [2]], ["dubs", [3]], ["twolves", [3]], ["wolves", [3, 4]], ["vgk", [5]], ["bolts", [5]], ["spurs", [7]]];

it("the main search (Today, All bets, Parlay, Check a bet)", () => {
  const ix = buildSearch(TITLES.map((t, i) => ({ id: String(i), question: t, event: t, slug: `s-${i}`, sides: [{ outcome: "Yes" }, { outcome: "No" }], tags: [], niche: "", category: "sports", market_type: "moneyline", derived: {} })) as never, new Map());
  for (const [q, want] of WANT) expect([...ix.find(parse(q).text.join(" "))!.keys()].map(Number).sort(), q).toEqual(want);
});

it("Polymarket bets without a price yet", () => {
  const poly = indexFromPmFile({ meta: { fetched_at: NOW }, rows: TITLES.map((t, i) => [String(i), t, t, `s-${i}`, "sports", "", [], 9, NOW + 9e5]) } as never);
  for (const [q, want] of WANT) expect(searchUnpriced(poly, new Set<string>(), { q, limit: 50 }, NOW).rows.map((r) => Number(r.id)).sort(), q).toEqual(want);
});

it("only whole names count, and the short ones are those Kalshi's bets answer to", () => {
  for (const t of ["Will a senator resign?", "Capitalism approval above 50%?", "Bitcoin above $76,000", ""]) expect(shortNames(t), t).toEqual([]);
  const known = new Set(Object.values(KALSHI_TEAMS).flatMap((l) => Object.values(l)).flatMap((n) => n.split(" ")));
  const all = "Cavaliers Clippers Mavericks Nuggets Pelicans Timberwolves Warriors 76ers 49ers Buccaneers Chargers Commanders Dolphins Jaguars Patriots Vikings Avalanche Canadiens Canucks Capitals Islanders Lightning Penguins Predators Diamondbacks Yankees";
  expect(shortNames(all).length).toBe(26);   // Chargers and Lightning are both "bolts", Timberwolves have two
  for (const n of shortNames(all)) expect(known.has(n), n).toBe(true);
});
