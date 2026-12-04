// M4: which game a market belongs to, however Polymarket spells its slug. "nfl-ind-hou-2026-12-04" and "nfl-hou-ind-2026-12-04"
// are one game; so are "nfl-ind-hou" (no date stem) and the dated one when they share the sport, a team and the kickoff (±15 min).
// Normalised slug tokens stand in for the engine's team names (engine/match/names.py has no TS twin).
export interface GameId { key: string; sport: string; teams: string[]; kick: number }

const KICK_WINDOW = 15 * 60;
const SUFFIX = new Set(["exact", "score", "more", "markets", "total", "totals", "spread", "spreads", "moneyline", "props", "halftime", "result"]);

export function gameId(m: { slug: string; event_id: string; closes_at: number }): GameId {
  const slug = m.slug.toLowerCase();
  const dated = /^([a-z0-9]+)-(.+?)-(\d{4}-\d{2}-\d{2})(?:-|$)/.exec(slug);
  const bare = /^([a-z0-9]+)-(.+)$/.exec(slug);
  const sport = dated?.[1] ?? bare?.[1] ?? "";
  const body = dated?.[2] ?? bare?.[2] ?? "";
  const teams = [...new Set(body.split("-").filter((t) => t && !SUFFIX.has(t)))].sort();
  const key = dated ? `${sport}|${teams.join("-")}|${dated[3]}` : `e:${m.event_id}`;
  return { key, sport, teams, kick: m.closes_at };
}

/** Two bets of one game: the same key, or the same sport and kickoff (±15 min) with a team in common. */
export const sameGameId = (a: GameId, b: GameId): boolean =>
  a.key === b.key || (!!a.sport && a.sport === b.sport && Math.abs(a.kick - b.kick) <= KICK_WINDOW && a.teams.some((t) => b.teams.includes(t)));
