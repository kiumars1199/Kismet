// "lakers tonight" on Check a bet found nothing when they play tomorrow (Dec 30). A team's open bets are its next game's, so when no bet is open for the day
// typed, the name alone is looked for. Not "nba tonight": that asks for a day's games, and other days' are no answer.
import { parse, removeChip } from "@/lib/search/parse";

/** `q` without its day or hour, when a name is left. undefined = it has none, or nothing but a sport is left. */
export function withoutDay(q: string, cities: string[] = [], tz?: string): string | undefined {
  const p = parse(q, { cities, tz }), when = p.chips.filter((c) => c.kind === "time");
  return when.length && p.text.length ? when.reduce(removeChip, q) : undefined;
}
