// Smart search parser (docs/13 § Grammar). Pure: runs on the server (apply) and in the browser (chips).
// Tokens are pulled out left to right; whatever is left is free text, matched fuzzily by the index.
import { TEAM_CITY } from "./leads";
import type { FilterState, SortKey } from "@/lib/filters/state";
import { TAXONOMY } from "@/lib/taxonomy";
import type { MarketType } from "@/lib/types";
import { plainLines } from "./typed";
import { BOWL_NAMES } from "./bowls";
import { SEASON_WINS } from "./seasonWins";
import { COLLEGE_TOO, CONTEXT_ALIASES, TEXT_ALIASES, TOPIC_ALIASES } from "./aliases";

export const SLUG_URL = /polymarket\.com\/(?:[a-z]{2}\/)?(?:event|market)\/([^/?#\s]+)/i;

type Period = NonNullable<FilterState["periods"]>[number];
type ChipKind = "text" | "pays" | "price" | "chance" | "return" | "time" | "side" | "type" | "period" | "topic" | "sort" | "link";
export interface Chip { kind: ChipKind; label: string; raw: string }   // raw = the typed words (remove = cut them from q)

export interface ParsedQuery {
  text: string[];                       // leftover words, matched fuzzily
  pays?: [number, number]; price?: [number, number]; chance?: [number, number];
  roiMin?: number; closes?: { from: number; to: number };
  side?: FilterState["side"]; marketTypes?: MarketType[]; periods?: Period[]; topics?: string[];
  sort?: { key: SortKey; dir: "asc" | "desc" };
  chips: Chip[];
  liftsLongShotFloor: boolean;          // pays >= 2.5x, price <= 40¢, chance < 40%, or "long shot"
}
/** `asNames`: a word that picks a topic ("goals", "league") is looked for in the titles instead. `asWords`: so is a date ("jan 1"). */
export interface ParseCtx { cities?: string[]; now?: number; tz?: string; asNames?: boolean; asWords?: boolean }

const H = 3_600_000, D = 24 * H;
const r2 = (x: number) => Math.round(x * 100) / 100;
const xs = (n: number) => `${r2(n)}x`;
/** Initials stay capitals in "Searching for ...": "Afc Champion", "Nba Mvp", "Us Iran" (Dec 31). */
const INITIALS = /\b(?:[an]fc|nfl|nba|nhl|mlb|mls|ufc|wwe|ncaa|cfp|mvp|roty|tds?|pga|epl|psg|usc|ucla|lsu|tcu|byu|smu|unc|us|usa|uk|eu|un|uae|ai|gdp|cpi|fbi|cia|ceo|aoc|rfk|gta|nyc|btc|eth|xrp|wti)\b/gi;
const title = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(INITIALS, (w) => w.toUpperCase());
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const NUM = String.raw`(\d+(?:\.\d+)?)`;
const CASH = String.raw`\$?(\d[\d,]*(?:\.\d+)?)(?:\s?(?:dollars|bucks))?`;
const PCT = "(?:%|percent)";
const END = String.raw`(?=\s|$|[,;]|[?!.]+(?:\s|$))`;   // "chiefs tonight?" looked for the word tonight (Dec 26)
const re = (src: string) => new RegExp(`^(?:${src})${END}`, "i");

/** "≈ N" → [0.87N, 1.15N] (docs/13 Grammar). */
const around = (n: number): [number, number] => [r2(0.87 * n), r2(1.15 * n)];
/** American odds → multiplier: +200 → 3.0, −150 → 1.67. */
export const american = (sign: string, a: number) => (sign === "+" ? 1 + a / 100 : 1 + 100 / a);

// ---- time windows in the user's timezone --------------------------------------------------------------------
function offset(t: number, tz: string): number {
  try {
    const d = new Date(t);
    return Date.parse(d.toLocaleString("en-US", { timeZone: tz })) - Date.parse(d.toLocaleString("en-US", { timeZone: "UTC" }));
  } catch {
    return 0;   // unknown zone → UTC
  }
}
/** A weather bet is about its city's day and closes when that ends: Chicago's Dec 31 at 1 AM on Jan 1 in New York. So "chicago weather today" found nothing, and
 *  "tomorrow" listed today's (Dec 31). Whole days typed are read as they fall in Los Angeles, the last of the cities; "in 3 hours" stays as it is. */
function weatherDay(w: { from: number; to: number }, now: number, tz: string): { from: number; to: number } {
  const off = offset(now, tz), late = Math.max(0, off - offset(now, "America/Los_Angeles")), end = (((w.to + off) % D) + D) % D;
  return end && end !== 4 * H ? w : { from: w.from > now ? w.from + late : w.from, to: w.to - end + late };
}
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
// ponytail: one offset for the whole window; a DST switch inside the window shifts its edge by an hour.
export function timeWindow(kind: string, now: number, tz = "UTC", hours = 0): { from: number; to: number } {
  const off = offset(now, tz);
  const sod = now + off - ((((now + off) % D) + D) % D) - off;   // local midnight today, as UTC ms
  const dow = new Date(now + off).getUTCDay();                    // 0 = Sunday
  switch (kind) {
    case "today": return { from: now, to: sod + D };
    // closes before 4 AM; typed after midnight ("tonight" at 1 AM), it is the night already under way, not the next one
    case "tonight": return { from: now, to: now - sod < 4 * H ? sod + 4 * H : sod + D + 4 * H };
    case "tomorrow": return { from: sod + D, to: sod + 2 * D };
    case "day after tomorrow": return { from: sod + 2 * D, to: sod + 3 * D };
    case "tomorrow night": return { from: sod + D, to: sod + 2 * D + 4 * H };
    case "weekend": {
      if (dow === 6) return { from: now, to: sod + 2 * D };
      if (dow === 0) return { from: now, to: sod + D };
      const sat = sod + (6 - dow) * D;
      return { from: sat, to: sat + 2 * D };
    }
    case "sunday": case "monday": case "tuesday": case "wednesday": case "thursday": case "friday": case "saturday": {
      const day = sod + ((WEEKDAYS.indexOf(kind) - dow + 7) % 7) * D;   // the next one; today, when it is that day
      return { from: Math.max(now, day), to: day + D };
    }
    case "hours": return { from: now, to: now + hours * H };
    default: return { from: now, to: now + 7 * D };               // "this week": the next 7 days
  }
}

// Dec 26: "jan 1", "nfl 1/3", "new year's day" looked for "jan" and "1" in a bet's title. The next such day, up to DATE_AHEAD days on: further away it
// is a deadline in a title ("June 30"), not a day of games, and so is one after "by" or "before".
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE_AHEAD = 45;
const DATE = new RegExp(String.raw`^(?:on\s+)?(?:(?<mon>jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s*(?<day>\d{1,2})(?:st|nd|rd|th)?|(?<m>\d{1,2})/(?<d>\d{1,2})|(?<name>new year[’']?s'? eve|nye|new year[’']?s'? day|new year(?:s[’']?|[’']s)(?!\s+(?:eve|day|resolution|hono|rockin))|christmas eve|christmas day))(?!\s*,?\s*\d)(?!/)(?=\s|$|[,;?!.])`, "i");
const DEADLINE = /\b(?:by|before|after|until|till|through|since|than|above|below|over|under)$/i;
const NAMED: Record<string, [number, number]> = { "new years eve": [11, 31], nye: [11, 31], "new years day": [0, 1], "new years": [0, 1], "christmas eve": [11, 24], "christmas day": [11, 25] };
function dateWindow(m: RegExpExecArray, now: number, tz: string): { from: number; to: number; label: string } | null {
  const g = m.groups!, name = g.name?.toLowerCase().replace(/[’']/g, ""), both = name === "new years";   // Dec 31: "new year's games" are the eve's and the day's
  const [mo, d] = name ? NAMED[name]! : g.mon ? [MONTHS.indexOf(g.mon.slice(0, 3).toLowerCase()), +g.day!] : [+g.m! - 1, +g.d!];
  const off = offset(now, tz), local = new Date(now + off), today = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  for (const y of [local.getUTCFullYear(), local.getUTCFullYear() + 1]) {   // "jan 1" in December is next year's
    const at = Date.UTC(y, mo, d), day = new Date(at);
    if (day.getUTCMonth() !== mo || day.getUTCDate() !== d) continue;   // "feb 30"
    if (at >= today && at - today <= DATE_AHEAD * D) return { from: Math.max(now, at - off - (both ? D : 0)), to: at - off + D, label: both ? "Closes Dec 31 or Jan 1" : `Closes ${title(MONTHS[mo]!)} ${d}` };
  }
  return null;
}

/** Dec 30: "7pm games", "nba at 7:30", "friday night nba", "games this afternoon" looked for "7pm", "night" and "afternoon" in the titles and found nothing. A time
 *  narrows the day typed with it, before or after it; with none, it is the next such time. "7" alone is one only where a game starts at it. */
const HOUR = String.raw`(?<h>\d{1,2})(?::(?<min>[0-5]\d))?\s?(?<half>[ap])\.?m\.?`, CLOCK_24 = String.raw`(?<h2>\d{1,2}):(?<min2>[0-5]\d)`;
const CLOCK = new RegExp(String.raw`^(?:(?:starting|starts?|playing)\s+)?(?:(?<way>after|before|from|until|at|around|by)\s+)?(?:${HOUR}|${CLOCK_24}|(?<bare>\d{1,2}))(?:\s+(?<zone>[ecp])[sd]?t)?(?=\s|$|[,;?!.])`, "i");
const ZONES: Record<string, string> = { e: "America/New_York", c: "America/Chicago", p: "America/Los_Angeles" };
const PART = /^(?!tomorrow night)(?:(?:(?<next>next\s+)?(?<day>today|tomorrow|sun(?:day)?|mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?)|this|in the)\s+)(?<part>morning|afternoon|evening|night)(?!\s+(?:football|live|lights|raw|smackdown)\b)(?=\s|$|[,;?!.])/i;
const PARTS: Record<string, [number, number]> = { morning: [4, 12], afternoon: [12, 18], evening: [17, 28], night: [17, 28] };
interface Hours { from: number; to: number; tz?: string }   // hours after midnight; past 24 = after the next one
function clockHours(m: RegExpExecArray, before: string): (Hours & { label: string }) | null {
  const g = m.groups!, way = g.way?.toLowerCase();
  // "over 2 at 7", "week 7": a number alone is an hour only in "games at 7", "starting at 7", "tonight after 8"
  if (g.bare && !(way && (/^(?:start|play)/i.test(m[0]) || /\b(?:games?|match(?:es)?|fights?|today|tonight|tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day)$/i.test(before)))) return null;
  let h = +(g.h ?? g.h2 ?? g.bare!); const min = +(g.min ?? g.min2 ?? 0);
  if (g.h || g.bare) { if (h < 1 || h > 12) return null; h = (h % 12) + (g.half ? (/p/i.test(g.half) ? 12 : 0) : h === 11 ? 0 : 12); } else if (h > 23) return null; else if (h > 0 && h < 11 && g.h2!.length === 1) h += 12;   // "7:30": the evening's
  const tz = g.zone && ZONES[g.zone.toLowerCase()], t = h + min / 60, name = `${h % 12 || 12}${min ? `:${String(min).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
  if (way === "after" || way === "from") return { tz, from: t, to: Math.max(28, t + 1), label: `After ${name}` };
  if (way === "before" || way === "until" || way === "by") return { tz, from: 0, to: t, label: `Before ${name}` };
  return { tz, from: t - 0.25, to: t + (min ? 0.25 : 0.99), label: `Around ${name}` };
}
/** The hours asked for, on the day typed, or the next day that still has them. */
function onDay(hours: Hours, day: { from: number; to: number } | undefined, now: number, tz: string): { from: number; to: number } {
  const off = offset(now, tz), start = day?.from ?? now, sod = Math.floor((start + off) / D) * D - off;
  const at = (k: number) => ({ from: Math.max(start, sod + k * D + hours.from * H), to: sod + k * D + hours.to * H });
  return at(0).to > start ? at(0) : at(1);
}

/** Dec 31: "sat nba", "fri night", "sunday's games" and "next friday" looked for those words in the titles. A day cut short is one with "this" or "next"
 *  before it, or beside a league, a game or another day: "sun" alone is a team on its way to "suns". "Next friday" is next week's, and its label has the date. */
const DAY_WORD = new RegExp(String.raw`^(?:(?<which>this|next|on)\s+)?(?:(?<full>${WEEKDAYS.join("|")}|thurs|tues|weds)(?:[’']?s)?|(?<short>sun|mon|tue|wed|thur?|fri|sat))(?!\s+night\s+(?:football|live))(?=\s|$|[,;/&?!.])`, "i");
const DAY_BESIDE = /\b(?:nba|wnba|nfl|nhl|mlb|mls|epl|ncaa\w*|cfb|cbb|ufc|college|soccer|football|basketball|baseball|hockey|tennis|golf|games?|fights?|match(?:es)?|bets?|picks?|parlays?)\b|\b(?:sun|mon|tue|wed|thur?|fri|sat)\b.*\b(?:sun|mon|tue|wed|thur?|fri|sat)\b/i, SUN_TEAM = /\b(?:connecticut|phoenix) sun\b/i;
const weekday = (word: string): string => WEEKDAYS.find((d) => d.startsWith(word.slice(0, 3).toLowerCase())) ?? word.toLowerCase();
function weekdayWindow(day: string, next: boolean, now: number, tz: string): { from: number; to: number; label: string } {
  if (!next) return { ...timeWindow(day, now, tz), label: `Closes ${title(day)}` };
  const today = timeWindow("tomorrow", now, tz).from - D, dow = new Date(now + offset(now, tz)).getUTCDay();
  const from = today + (((8 - dow) % 7 || 7) + ((WEEKDAYS.indexOf(day) + 6) % 7)) * D, on = new Date(from + D / 2 + offset(now, tz));
  return { from, to: from + D, label: `Closes ${title(day)}, ${title(MONTHS[on.getUTCMonth()]!)} ${on.getUTCDate()}` };
}
/** Two days typed are both of them ("nba today and tomorrow" listed only tomorrow, under a label with both); a day in a week is that day. */
type Window = { from: number; to: number };
function together(a: Window, b: Window): Window {
  const inside = (x: Window, y: Window) => x.from >= y.from && x.to <= y.to;
  if (a.from === b.from && Math.abs(a.to - b.to) <= 4 * H) return a.to > b.to ? a : b;   // "today and tonight"
  return inside(a, b) ? a : inside(b, a) ? b : { from: Math.min(a.from, b.from), to: Math.max(a.to, b.to) };
}

const TO_ONE = /^(\d{1,3}) to (?:1|one)(?=\s*(?:$|[?!.]|(?:bets?|picks?|games?)\b))/i;

/** Dec 30: "bitcoin this month", "nba next week", "fed next year" looked for those words in a bet's title. A title that has them still comes first (asWords).
 *  Kalshi's months and years end at midnight in New York, so where the clock is ahead of it, a month's last bets are not the next month's. */
const PERIOD = /^(?:(?<which>this|next)\s+(?<unit>month|year|week|weekend)|(?:the\s+)?end of (?:the\s+|this\s+)?(?<end>month|year))(?=\s|$|[,;]|[?!.]+(?:\s|$))/i;
function periodWindow(m: RegExpExecArray, now: number, tz: string): { from: number; to: number; label: string } | null {
  const next = m.groups!.which?.toLowerCase() === "next", unit = (m.groups!.unit ?? m.groups!.end!).toLowerCase(), label = `Closes ${next ? "next" : "this"} ${unit}`;
  const off = offset(now, tz), local = new Date(now + off), y = local.getUTCFullYear(), mo = local.getUTCMonth(), d = local.getUTCDate(), dow = local.getUTCDay();
  if (unit === "week" || unit === "weekend") {
    if (!next) return null;   // TIME_WORDS has them
    const monday = Date.UTC(y, mo, d + ((8 - dow) % 7 || 7)) - off;   // the weekend after this one is next week's
    return { from: unit === "week" ? monday : monday + 5 * D, to: monday + 7 * D, label };
  }
  const n = next ? 1 : 0, behind = Math.min(off, offset(now, "America/New_York")), first = (k: number) => (unit === "month" ? Date.UTC(y, mo + k, 1) : Date.UTC(y + k, 0, 1)) - behind;
  return { from: next ? first(n) : now, to: first(n + 1), label };
}

/** "nfl week 17", "chiefs wk 17" looked for the words "week" and "17" and found nothing (Dec 27). Week 1's Thursday is the first after Labor Day, and a
 *  week's games run from Wednesday to Tuesday (a Tuesday game is a postponed one). A week that is over, or another league's, is left as words. */
const NFL_WEEK = /^(?:(?:week|wk)\s*(1[0-8]|[1-9])|(wild[- ]?card|divisional)(?: (?:round|weekend|playoffs?))?)(?=\s|$|[,;?!.])/i, OTHER_LEAGUE = /\b(?:college|ncaa\w*|cfb|cfp|nba|nhl|mlb|mls|epl|premier league|fantasy)\b/i;
/** Dec 31: "wild card games", "divisional round" too: the two playoff weekends after week 18, once they are near (baseball has a wild card in the autumn). */
const ROUND_AHEAD = 24;
function nflWeek(week: number, now: number, tz: string): { from: number; to: number } | null {
  const local = new Date(now + offset(now, tz)), year = local.getUTCFullYear() - (local.getUTCMonth() < 2 ? 1 : 0);   // January's games are last year's season
  const sep1 = Date.UTC(year, 8, 1), wednesday = sep1 + ((8 - new Date(sep1).getUTCDay()) % 7 + 2 + 7 * (week - 1)) * D, from = wednesday - offset(wednesday, tz);
  return from + 7 * D > now ? { from: Math.max(now, from), to: from + 7 * D } : null;
}

// ---- rules ----------------------------------------------------------------------------------------------------
type Rule = [RegExp, (m: RegExpExecArray, p: ParsedQuery, ctx: Required<ParseCtx>) => Omit<Chip, "raw"> | null];

/** Words that say nothing about which bet is meant. */
export const STOP: ReadonlySet<string> = new Set(["bet", "bets", "betting", "prediction", "predictions", "market", "markets", "the", "a", "an", "on", "for", "show", "me", "find",
  "any", "all", "games", "game", "match", "matches", "with", "and", "to", "of", "at", "vs", "vs.", "v", "versus", "against", "odds", "pays", "pay", "paying", "payout", "around", "about", "~",
  // how people ask (Dec 23: "will texans win", "texans to win!!" and "who wins colts texans" found nothing)
  "will", "win", "wins", "winning", "beat", "beats", "who", "is", "are", "does", "do", "can", "should", "i", "my", "in", "tonights", "tonight's", "please",
  "scorer", "scorers", "score", "scores", "lose", "loses", "won't", "won’t", "wont", "don't", "don’t", "dont", "doesn't", "doesn’t", "doesnt", "aren't", "aren’t", "arent", "isn't", "isn’t", "isnt", "upset", "upsets", "outright",
  "hit", "reach", "make", "makes", "there", "be", "happen", "happening",   // "chiefs make the playoffs" (Dec 27): Kalshi writes "Playoff Qualifiers"
  "parlay", "parlays", "sgp",   // "chiefs parlay" (Dec 27): no bet's title says it
  "that", "which", "give", "gives",   // "bets that pay over 2x" (Dec 30)
  "playing", "plays", "what", "by", "every", "or",
  "degrees", "degree", "anything", "something", "have",   // "miami over 80 degrees", "anything tonight" (Dec 31)
  "what's", "what’s", "whats", "when", "when's", "when’s", "whens", "who's", "who’s", "whos", "play", "picks", "wager", "wagers",   // "when do the lakers play", "what's on tonight", "best picks today" (Dec 30)
  ]);   // "chase to score", "colts lose" (Dec 26): which side is lib/check/kalshi-find.ts

/** The leagues "the playoffs" are. */
const PLAYOFFS = ["sports.nfl", "sports.nba", "sports.nhl", "sports.mlb", "sports.cfb"];
const PHRASES: Record<string, (p: ParsedQuery) => Omit<Chip, "raw">> = {
  ...Object.fromEntries(["50/50", "50-50", "50 50"].map((w) => [w, (p: ParsedQuery) => ((p.chance = [0.4, 0.55]), { kind: "chance" as const, label: "Coin flip (40–55%)" })])),
  ...Object.fromEntries(["triple up", "triple my money", "triple your money"].map((w) => [w, (p: ParsedQuery) => pays(p, around(3), "Pays ~3x")])),
  ...Object.fromEntries(["popular", "most popular", "trending", "most traded"].map((w) => [w, (p: ParsedQuery) => ((p.sort = { key: "volume", dir: "desc" }), { kind: "sort" as const, label: "Most traded first" })])),
  ...Object.fromEntries(["high chance", "highest chance", "high win rate", "high probability", "sure bet", "sure bets", "low risk", "lower risk", "lowest risk", "less risky", "least risky"].map((w) => [w, (p: ParsedQuery) => ((p.chance = [0.8, 1]), { kind: "chance" as const, label: "Likely (80%+)" })])),
  // Jan 2: "big favorites" began with Sao Paulo's weather at 99%: a favorite is a team, as "favorites" alone reads it. "huge underdogs" found nothing
  ...Object.fromEntries(["big", "bigger", "biggest", "heavy", "heaviest", "huge"].flatMap((size) => [
    ...["favorite", "favorites", "favourite", "favourites"].map((w) => [`${size} ${w}`, (p: ParsedQuery) => ((p.side = "favorite"), (p.chance = [0.8, 1]), { kind: "chance" as const, label: "Likely (80%+)" })]),
    ...["underdog", "underdogs", "dog", "dogs"].map((w) => [`${size} ${w}`, (p: ParsedQuery) => ((p.side = "underdog"), (p.chance = [0, 0.25]), { kind: "chance" as const, label: "Big underdogs (under 25%)" })]),
  ])),
  "coin flip": (p) => ((p.chance = [0.4, 0.55]), { kind: "chance", label: "Coin flip (40–55%)" }),
  "coin flips": (p) => ((p.chance = [0.4, 0.55]), { kind: "chance", label: "Coin flip (40–55%)" }),
  "toss up": (p) => ((p.chance = [0.4, 0.55]), { kind: "chance", label: "Coin flip (40–55%)" }),
  ...Object.fromEntries(["pick em", "pick'em", "pickem", "coin toss"].map((w) => [w, (p: ParsedQuery) => ((p.chance = [0.4, 0.55]), { kind: "chance" as const, label: "Coin flip (40–55%)" })])),
  "toss-up": (p) => ((p.chance = [0.4, 0.55]), { kind: "chance", label: "Coin flip (40–55%)" }),
  "long shot": (p) => ((p.chance = [0, 0.4]), { kind: "chance", label: "Long shots (under 40%)" }),
  "long shots": (p) => ((p.chance = [0, 0.4]), { kind: "chance", label: "Long shots (under 40%)" }),
  ...Object.fromEntries(["high risk", "risky"].map((w) => [w, (p: ParsedQuery) => ((p.chance = [0, 0.4]), { kind: "chance" as const, label: "Long shots (under 40%)" })])),
  longshot: (p) => ((p.chance = [0, 0.4]), { kind: "chance", label: "Long shots (under 40%)" }),
  longshots: (p) => ((p.chance = [0, 0.4]), { kind: "chance", label: "Long shots (under 40%)" }),
  likely: (p) => ((p.chance = [0.8, 1]), { kind: "chance", label: "Likely (80%+)" }),
  "most likely": (p) => ((p.chance = [0.8, 1]), (p.sort = { key: "win_prob", dir: "desc" }), { kind: "chance", label: "Likely (80%+)" }),
  safe: (p) => ((p.chance = [0.8, 1]), { kind: "chance", label: "Likely (80%+)" }),
  safest: (p) => ((p.sort = { key: "win_prob", dir: "desc" }), { kind: "sort", label: "Most likely first" }),
  good: (p) => ((p.roiMin = 10), { kind: "return", label: "Return 10%+" }),
  "good edge": (p) => ((p.roiMin = 10), { kind: "return", label: "Return 10%+" }),
  "good value": (p) => ((p.roiMin = 10), { kind: "return", label: "Return 10%+" }),
  value: (p) => ((p.roiMin = 10), { kind: "return", label: "Return 10%+" }),
  edge: (p) => ((p.roiMin ??= 0.01), { kind: "return", label: "Return above 0%" }),
  great: (p) => ((p.roiMin = 20), (p.sort = { key: "roi", dir: "desc" }), { kind: "return", label: "Return 20%+" }),
  "great value": (p) => ((p.roiMin = 20), (p.sort = { key: "roi", dir: "desc" }), { kind: "return", label: "Return 20%+" }),
  // "best" sorts only: the docs/13 example "ufc tonight best" → sort best return (no 20% cut).
  best: (p) => ((p.sort = { key: "roi", dir: "desc" }), { kind: "sort", label: "Best return first" }),
  "highest return": (p) => ((p.sort = { key: "roi", dir: "desc" }), { kind: "sort", label: "Best return first" }),
  "best return": (p) => ((p.sort = { key: "roi", dir: "desc" }), { kind: "sort", label: "Best return first" }),
  soonest: (p) => ((p.sort = { key: "closes", dir: "asc" }), { kind: "sort", label: "Closing soon first" }),
  "closing soon": (p) => ((p.sort = { key: "closes", dir: "asc" }), { kind: "sort", label: "Closing soon first" }),
  ...Object.fromEntries(["starting soon", "starts soon", "coming up"].map((w) => [w, (p: ParsedQuery) => ((p.sort = { key: "closes", dir: "asc" }), { kind: "sort" as const, label: "Closing soon first" })])),
  "ending soon": (p) => ((p.sort = { key: "closes", dir: "asc" }), { kind: "sort", label: "Closing soon first" }),
  // Dec 30: "top bets", "new bets", "bet of the day" looked for "top", "new" and "day" in the titles
  ...Object.fromEntries(["new bets", "new markets", "newest bets", "latest bets", "just added"].map((w) => [w, (p: ParsedQuery) => ((p.sort = { key: "newest", dir: "desc" }), { kind: "sort" as const, label: "Newest first" })])),
  ...Object.fromEntries(["hot bets", "hottest bets", "popular bets", "most popular bets", "biggest bets"].map((w) => [w, (p: ParsedQuery) => ((p.sort = { key: "volume", dir: "desc" }), { kind: "sort" as const, label: "Most traded first" })])),
  newest: (p) => ((p.sort = { key: "newest", dir: "desc" }), { kind: "sort", label: "Newest first" }),
  "biggest payout": (p) => ((p.sort = { key: "pays", dir: "desc" }), { kind: "sort", label: "Biggest payout first" }),
  ...Object.fromEntries(["big payout", "big payouts", "high payout", "high payouts", "highest payout", "highest payouts", "huge payout", "huge payouts"].map((w) => [w, (p: ParsedQuery) => ((p.sort = { key: "pays", dir: "desc" }), { kind: "sort" as const, label: "Biggest payout first" })])),
  // a cheap bet is one with a low price, so a big payout ("cheap nba bets" found nothing, Dec 30)
  ...Object.fromEntries(["cheap", "cheaper", "cheapest"].map((w) => [w, (p: ParsedQuery) => ((p.sort = { key: "pays", dir: "desc" }), { kind: "sort" as const, label: "Biggest payout first" })])),
  "biggest payouts": (p) => ((p.sort = { key: "pays", dir: "desc" }), { kind: "sort", label: "Biggest payout first" }),
  // No scan lists a game in play (Dec 24: 0 of 13,971 bets), so "live" as a filter always came back empty. What is on soonest is the honest answer.
  ...Object.fromEntries(["live", "live now", "in play", "right now", "rn", "on now", "on right now"].map((w) => [w, (p: ParsedQuery) => ((p.sort = { key: "closes", dir: "asc" }), { kind: "sort" as const, label: "Closing soon first" })])),
  ...Object.fromEntries(["double up", "double my money", "double your money", "double or nothing", "even money", "even odds", "evens"].map((w) => [w, (p: ParsedQuery) => pays(p, around(2), "Pays ~2x")])),
  yes: (p) => ((p.side = "yes"), { kind: "side", label: "Yes side" }),
  no: (p) => ((p.side = "no"), { kind: "side", label: "No side" }),
  ...Object.fromEntries(["favorite", "favorites", "favourite", "favourites", "fav", "favs"].map((w) => [w, (p: ParsedQuery) => ((p.side = "favorite"), { kind: "side" as const, label: "Favorites" })])),
  ...Object.fromEntries(["underdog", "underdogs", "dog", "dogs"].map((w) => [w, (p: ParsedQuery) => ((p.side = "underdog"), { kind: "side" as const, label: "Underdogs" })])),
  ...Object.fromEntries(([
    [["moneyline", "moneylines", "money line", "ml", "m/l", "to win", "winner", "winners"], "moneyline", "Moneyline"],
    [["spread", "spreads", "handicap", "covers", "to cover", "cover the spread", "to cover the spread"], "spreads", "Spreads"],
    [["total", "totals", "o/u", "over/under", "over/unders", "over under", "over unders", "over-under", "over-unders", "over and under", "over or under"], "totals", "Totals"],
    [["prop", "props", "player props", "player stats"], "props", "Props"],
  ] as [string[], MarketType, string][]).flatMap(([ws, t, label]) => ws.map((w) => [w, (p: ParsedQuery) => ((p.marketTypes = [...new Set([...(p.marketTypes ?? []), t])]), { kind: "type" as const, label })]))),
  ...Object.fromEntries(([
    [["1h", "first half", "1st half"], "1H", "First half"],
    [["2h", "second half", "2nd half"], "2H", "Second half"],
    [["1q", "first quarter", "1st quarter"], "1Q", "First quarter"],
  ] as [string[], Period, string][]).flatMap(([ws, per, label]) => ws.map((w) => [w, (p: ParsedQuery) => ((p.periods = [...new Set([...(p.periods ?? []), per])]), { kind: "period" as const, label })]))),
};

const TIME_WORDS: Record<string, [string, string]> = {
  today: ["today", "Closes today"], tonight: ["tonight", "Closes tonight"], tomorrow: ["tomorrow", "Closes tomorrow"],
  "this week": ["week", "Closes this week"], "this weekend": ["weekend", "Closes this weekend"], weekend: ["weekend", "Closes this weekend"],
  // Dec 26: "tonight's games" found nothing
  ...Object.fromEntries(["today", "tonight", "tomorrow"].flatMap((d) => [`${d}s`, `${d}'s`, `${d}’s`].map((w) => [w, [d, `Closes ${d}`]]))),
  // Dec 30: so did these spellings, and "tomorrow night" looked for the word night
  tonite: ["tonight", "Closes tonight"], "2nite": ["tonight", "Closes tonight"], tmrw: ["tomorrow", "Closes tomorrow"], tmr: ["tomorrow", "Closes tomorrow"], tmw: ["tomorrow", "Closes tomorrow"],
  "tomorrow night": ["tomorrow night", "Closes tomorrow night"], "later today": ["today", "Closes today"], "later tonight": ["tonight", "Closes tonight"],
  "day after tomorrow": ["day after tomorrow", "Closes the day after tomorrow"], "the day after tomorrow": ["day after tomorrow", "Closes the day after tomorrow"],
  ...Object.fromEntries(["tomorow", "tommorow", "tommorrow", "tomorro", "tomorrrow"].map((w) => [w, ["tomorrow", "Closes tomorrow"]])),
  // Dec 26: "eagles sunday" looked for the word Sunday in a bet's title and found nothing
  ...Object.fromEntries(WEEKDAYS.flatMap((d) => [d, `this ${d}`].map((w) => [w, [d, `Closes ${title(d)}`]]))),
};
/** The NFL's evening games by their TV names: that league, that day. */
const NFL_NIGHTS: Record<string, string> = {
  "mon night football": "monday", "sun night football": "sunday", "thurs night football": "thursday", "thu night football": "thursday",
  "monday night football": "monday", mnf: "monday", "sunday night football": "sunday", snf: "sunday", "thursday night football": "thursday", tnf: "thursday",
};

const pays = (p: ParsedQuery, r: [number, number], label: string) => ((p.pays = r), { kind: "pays" as const, label });
const approxPays = (p: ParsedQuery, n: number) => pays(p, around(n), `Pays ~${xs(n)}`);

const RULES: Rule[] = [
  // Jan 2: "nba win totals" found nothing on Today: "totals" was read as the points in a game, and "celtics wins this season" as the titles' own words
  [re(SEASON_WINS.source), (_, p) => said(p, "season wins")],
  // Dec 31: "win $100 on $20", "make $50 with $5"
  [re(String.raw`(?:to\s+)?(?:win|make|get|turn)\s+${CASH}\s+(?:on|with|from|off|for)\s+(?:a\s+)?\$${CASH.slice(3)}(?:\s+bet)?`), (m, p) => {
    const [back, stake] = [+m[1].replace(/,/g, ""), +m[2].replace(/,/g, "")];
    return stake > 0 && back > stake && back / stake <= 1000 ? approxPays(p, r2(back / stake)) : null;
  }],
  // "$5 on texans": the stake is not a word to look for ("bitcoin above $100,000" is: no "on" after it)
  [re(String.raw`\$[\d,.]+\s+on`), () => null],
  // return before chance: "+15%", "15% return"
  [re(String.raw`\+?${NUM}%\s*(?:return|roi|expected(?: return)?|profit)`), (m, p) => ((p.roiMin = +m[1]), { kind: "return", label: `Return ${+m[1]}%+` })],
  [re(String.raw`\+${NUM}%`), (m, p) => ((p.roiMin = +m[1]), { kind: "return", label: `Return ${+m[1]}%+` })],
  // Dec 30: "80-90%", "between 80% and 90%" were read as 90% and up, with the 80 to be in the title
  [re(String.raw`(?:between\s+|from\s+)?${NUM}\s?${PCT}?\s*(?:-|–|to|and)\s*${NUM}\s?${PCT}(?:\s*(?:chance|likely|to win))?`), (m, p) => {
    const [lo, hi] = [+m[1], +m[2]];
    if (lo >= hi || hi > 100) return null;
    p.chance = [lo / 100, hi / 100];
    return { kind: "chance", label: `Chance ${Math.round(lo)}–${Math.round(hi)}%` };
  }],
  // "nfl under 40%" was read as 40% and up, with the word "under" to be in the title (Dec 27)
  [re(String.raw`(?:(?:under|below|less than|at most|<)\s*${NUM}\s?${PCT}|${NUM}\s?${PCT}\s*or (?:less|lower|below|under))(?:\s*(?:chance|likely|to win))?`), (m, p) => {
    const v = Math.min(100, +(m[1] ?? m[2])) / 100;
    p.chance = [0, v];
    return { kind: "chance", label: `Chance under ${Math.round(v * 100)}%` };
  }],
  [re(String.raw`(?:(?:over|above|more than|at least|>)\s*)?${NUM}\s?${PCT}(?:\s*(?:or (?:more|better|higher|above|over|up)|and up|\+))?(?:\s*(?:chance|likely|to win))?`), (m, p) => {
    const v = Math.min(100, +m[1]) / 100;
    p.chance = [v, 1];
    return { kind: "chance", label: `Chance ${Math.round(v * 100)}%+` };
  }],
  // price in cents
  [re(String.raw`(?:under|below|less than|max|cheaper than|<)\s*${NUM}\s*(?:c|¢|cents?)`), (m, p) => ((p.price = [0, Math.min(1, +m[1] / 100)]), { kind: "price", label: `Price under ${+m[1]}%` })],
  [re(String.raw`(?:over|above|more than|min|>)\s*${NUM}\s*(?:c|¢|cents?)`), (m, p) => ((p.price = [Math.min(1, +m[1] / 100), 1]), { kind: "price", label: `Price over ${+m[1]}%` })],
  [re(String.raw`${NUM}\s*(?:c|¢|cents?)`), (m, p) => ((p.price = [Math.max(0, (+m[1] - 3) / 100), Math.min(1, (+m[1] + 3) / 100)]), { kind: "price", label: `Price ~${+m[1]}%` })],
  // Dec 30: "$10 to win 50", "turn 10 into 100" looked for a 10 and a 50 in the titles. What comes back, stake included, as Kalshi's own "To win" says it
  [re(String.raw`(?:(?:bet|risk|turn|put|stake)\s+)?${CASH}\s+(?:to (?:win|make|get|return)|into|(?:wins?|pays|makes|returns|gets)(?: me)?)\s+${CASH}`), (m, p) => {
    const [stake, back] = [+m[1].replace(/,/g, ""), +m[2].replace(/,/g, "")];
    return stake > 0 && back > stake && back / stake <= 1000 ? approxPays(p, r2(back / stake)) : null;
  }],
  // "chiefs win $20", "lakers to win $50": what you hope to win is in no title. Not "win $1 million"
  [re(String.raw`(?:to\s+)?wins?\s+(?:me\s+)?\$\d[\d,]*(?:\.\d+)?(?!\s*(?:k|m|b|thousand|million|billion)\b)`), () => null],
  // "real madrid or draw" listed only the draw on Today (Dec 31): which bet that is, is lib/check/winner.ts
  [re(String.raw`(?:to\s+)?(?:wins?\s+)?or\s+(?:to\s+)?(?:draws?|ties?)`), () => null],
  // "pays 2", "pays over 3", "pays double", "10 times my money". A number too big for a payout, or one that goes on ("pays 2 to 1"), is not one
  [re(String.raw`(?:pays?|paying)\s+(?:over|above|more than|at least)\s+(\d{1,2}(?:\.\d+)?)(?!\s*(?:to|and|or|dollars?|cents?|c)\b)`), (m, p) => (+m[1] > 1 ? pays(p, [+m[1], Infinity], `Pays ${xs(+m[1])}+`) : null)],
  [re(String.raw`(?:pays?|paying)\s+(\d{1,2}(?:\.\d+)?)(?!\s*(?:to|and|or|dollars?|cents?|c)\b)`), (m, p) => (+m[1] > 1 ? approxPays(p, +m[1]) : null)],
  [re(String.raw`(?:pays?|paying)\s+(double|triple)`), (m, p) => approxPays(p, /^d/i.test(m[1]) ? 2 : 3)],
  [re(String.raw`${NUM}\s+times\s+(?:my|your|the)\s+(?:money|bet|stake)`), (m, p) => (+m[1] > 1 ? approxPays(p, +m[1]) : null)],
  [re("plus money"), (_, p) => pays(p, [2, Infinity], "Pays 2x+")],
  // "closing today" looked for the word "closing" in the titles; "chiefs tonight" has no such word
  [re(String.raw`(?:clos(?:es?|ing)|end(?:s|ing)|start(?:s|ing)|settl(?:es|ing)|expir(?:es|ing))(?=\s+(?:today|tonight|tonite|tomorrow|tmrw|this week|this weekend|this (?:morning|afternoon|evening)|(?:in|within)\s+(?:the next\s+)?(?:an|\d+)\s?(?:h|m))[a-z]*(?:\s|$|[,;?!.]))`), () => null],
  // multipliers. "5 to 1 odds", "5/1 odds" (read as "pays 1x", Dec 30): five won on one staked, so six back. Without "odds", "2 to 1" may be a score
  [re(String.raw`(?:at\s+)?${NUM}\s?(?:to|/|-|:)\s?([1-9])(?:\s+(?:odds|payouts?|long ?shots?|underdogs?)|\s+on\s+my\s+money)`), (m, p) => approxPays(p, 1 + +m[1] / +m[2])],
  [re(String.raw`(?:under|below|less than|at most|<)\s*${NUM}\s?x`), (m, p) => pays(p, [1, +m[1]], `Pays under ${xs(+m[1])}`)],
  // Dec 30: "nba over 2x", "at least 2x" looked for "over" and "least" in the titles and found nothing
  [re(String.raw`(?:over|above|more than|at least|>)\s*${NUM}\s?x(?:\s*\+|\s+or more)?`), (m, p) => pays(p, [+m[1], Infinity], `Pays ${xs(+m[1])}+`)],
  [re(String.raw`(?:between\s+|from\s+)?${NUM}\s?x?\s*(?:-|–|to|and)\s*${NUM}\s?x`), (m, p) => pays(p, [+m[1], +m[2]], `Pays ${r2(+m[1])}–${xs(+m[2])}`)],
  [re(String.raw`${NUM}\s?x(?:\s*\+|\s+or more|\s+and up|\s+plus)`), (m, p) => pays(p, [+m[1], Infinity], `Pays ${xs(+m[1])}+`)],
  [re(String.raw`(?:${NUM}\s?x|x${NUM})(?:\s+(?:my|your) money)?`), (m, p) => approxPays(p, +(m[1] ?? m[2]))],
  // American odds (+200 / −150), decimal odds (@2.5, 2.5 odds)
  [re(String.raw`([+\-−])(\d{3,5})\s+(?:or (?:better|more|higher|longer)|and up)`), (m, p) => {
    const n = american(m[1] === "+" ? "+" : "-", +m[2]);
    return +m[2] < 100 ? null : pays(p, [r2(n), Infinity], `Pays ${xs(n)}+`);
  }],
  [re(String.raw`([+\-−])(\d{3,5})`), (m, p) => (+m[2] < 100 ? null : approxPays(p, american(m[1] === "+" ? "+" : "-", +m[2])))],   // "-000" is no odds (would pay Infinity)
  [re(String.raw`@\s?${NUM}|${NUM}\s+(?:decimal\s+)?odds`), (m, p) => approxPays(p, +(m[1] ?? m[2]))],
  // time: "in 6 hours", "next 6h"
  [re(String.raw`(?:in|next|within)\s+${NUM}\s*(?:h|hr|hrs|hours?)`), (m, p, c) => ((p.closes = timeWindow("hours", c.now, c.tz, +m[1])), { kind: "time", label: `Closes in ${+m[1]}h` })],
  [re(String.raw`(?:in|next|within)\s+${NUM}\s*(?:mins?|minutes?)`), (m, p, c) => ((p.closes = timeWindow("hours", c.now, c.tz, +m[1] / 60)), { kind: "time", label: `Closes in ${+m[1]} min` })],
  // Dec 31: "next 3 days", "within a week", "next few hours"
  [re(String.raw`(?:in|within|over)?\s*(?:the\s+)?(?:next|within|in)\s+(\d{1,2}|a|an|the|few|couple|a few|a couple|two|three)(?:\s+of)?\s+(hours?|days?|weeks?)`), (m, p, c) => {
    const w = m[1]!.toLowerCase(), unit = m[2]!.toLowerCase().replace(/s$/, ""), n = /^\d/.test(w) ? +w : /few|three/.test(w) ? 3 : /couple|two/.test(w) ? 2 : 1;
    p.closes = timeWindow("hours", c.now, c.tz, n * (unit === "hour" ? 1 : unit === "day" ? 24 : 168));
    return { kind: "time", label: `Closes in ${n} ${unit}${n === 1 ? "" : "s"}` };
  }],
  [re("(?:(?:in |within )?(?:the )?next|in an|within an|within the) hour"), (_, p, c) => ((p.closes = timeWindow("hours", c.now, c.tz, 1)), { kind: "time", label: "Closes in 1h" })],
];

/** Phrase table (longest first) for words that need no number. */
function phraseRule(phrases: string[], fn: (hit: string, p: ParsedQuery, ctx: Required<ParseCtx>) => Omit<Chip, "raw"> | null): Rule {
  const alt = [...phrases].sort((a, b) => b.length - a.length).map(esc).join("|");
  return [re(`(${alt})`), (m, p, c) => fn(m[1]!.toLowerCase(), p, c)];
}

const topicLabel = (id: string) => TAXONOMY[id]?.label ?? id;
const addTopic = (p: ParsedQuery, id: string) => {
  p.topics = [...new Set([...(p.topics ?? []), id])];
  return { kind: "topic" as const, label: topicLabel(id) };
};

/** "over $100k", "above 100,000", "over 50000" (that found nothing on Today, Dec 29): the title says "$100,000 or above", so the word would have to be in it for nothing. */
export const MONEY_WAY = /\b(?:over|above|under|below|past)\s+(?=\$|\d[\d,.]*k\b|\d{1,3}(?:,\d{3})+|\d{4,})/gi;
const METALS = "gold|silver|copper|oil", WAY = "(?:go(?:es|ing)? )?(?:up|down)";
/** What people say for a bet whose title has other words (Dec 26: each found nothing, "snow" listed rain, "next president" the European Commission's). */
const said = (p: ParsedQuery, words: string, topic?: string) => (p.text.push(...words.split(" ")), topic && addTopic(p, topic), { kind: "text" as const, label: title(words) });
const addType = (p: ParsedQuery, t: MarketType) => { p.marketTypes = [...new Set([...(p.marketTypes ?? []), t])]; };
const SAID: Rule[] = [
  // Jan 2: with no gold bet closing today, "gold price today" was the Vegas Golden Knights' game and "oil price" the Edmonton Oilers'. Gold is the metal with a price, a day or a way to go
  // beside it, not in "gold cup" or "gold medal". "will gold go up", "s&p up today" and "price of gold" found nothing
  [re(`(?:the )?(?:price|ounce|barrel) of (?:crude )?(${METALS})`), (m, p) => said(p, m[1]!.toLowerCase(), "finance.commodities")],
  [re(`(?:crude )?(${METALS})(?:(?: (?:spot|closing prices?|close|prices?|futures?))+(?: ${WAY})?| ${WAY}|(?= (?:today|tonight|tomorrow|this week)))`), (m, p) => said(p, m[1]!.toLowerCase(), "finance.commodities")],
  [re(`(s ?(?:&|and) ?p(?: ?500)?|sp ?500|spx|nasdaq(?:[ -]?100)?|dow(?: jones)?) ${WAY}`), (m, p) => said(p, m[1]!.toLowerCase().replace(/ ?(?:&|and) ?/, "&"))],
  // "stocks" alone: the market's own bets too, not only single companies'. "nvidia stock" stays Nvidia's
  [re(`stocks?(?! market)(?: prices?)?(?: ${WAY})?`), (_, p) => { const alone = !p.text.length && !p.topics, chip = addTopic(p, "finance.stocks"); if (alone) addTopic(p, "finance.daily-close"); return chip; }],
  [re("hourly"), () => null],
  [/^free(?=\s+(?:sports? |betting )?(?:picks?|bets?|tips?|parlays?)(?:\s|$|[,;?!.]))/i, () => null],   // "free picks" found bets on a chatbot's free plan (Jan 2)
  // Jan 2: a sport by its other names. Today answered "us football" with gas prices, "pro hockey" with basketball and "national football league" with college football; "men's tennis" found nothing
  [re("(?:american|u\\.?s\\.?a?|gridiron) football"), (_, p) => (addTopic(p, "sports.cfb"), { ...addTopic(p, "sports.nfl"), label: "Football" })],
  [re("national football league"), (_, p) => addTopic(p, "sports.nfl")],
  [re("(?:ice|pro|professional|men['’]?s) hockey|national hockey league"), (_, p) => addTopic(p, "sports.nhl")],
  [re("national basketball association"), (_, p) => addTopic(p, "sports.nba")],
  [re("(?:men['’]?s tennis|tennis men['’]?s?)"), (_, p) => addTopic(p, "sports.tennis.atp")],
  [re("(?:women['’]?s tennis|tennis women['’]?s?)"), (_, p) => addTopic(p, "sports.tennis.wta")],
  [re("men['’]?s (?:college|ncaa) basketball"), (_, p) => addTopic(p, "sports.ncaab")],
  [/^men['’]?s(?=\s+(?:basketball|soccer|football|golf)(?:\s|$|[,;?!.]))/i, () => null],
  [re("(?:english football|engl(?:and|ish) premier league|premier league england)"), (_, p) => addTopic(p, "sports.soccer.premier-league")],
  [re("ital(?:y|ian) serie a"), (_, p) => said(p, "serie a")],
  [re("(?:american|u\\.?s\\.?a?) soccer"), (_, p) => said(p, "mls")],
  [re("european (?:soccer|football)"), (_, p) => addTopic(p, "sports.soccer")],
  [re(String.raw`(?:interest )?rate (cut|hike)s?|(?:interest )?rates? (?:(?:be|get|getting|go|going) )(cut|lower(?:ed)?|down|hiked|raised|higher|up)|(cut|lower|raise|hike)s? (?:interest )?rates?`), (m, p) =>
    said(p, /cut|lower|down/i.test(m[1] ?? m[2] ?? m[3]!) ? "cut" : "hike", p.text.length ? undefined : "finance.fed")],   // "ecb rate cut" is not the Fed's
  [re("(?:(?:interest|intrest|interst|intrests) rates?|(?:fed|fomc|federal reserve) (?:meeting|decision|rates?))(?! (?:cut|hike))"), (_, p) => addTopic(p, "finance.fed")],
  [re("how (?:hot|cold|warm)(?: (?:will|is|does) it(?: be| get)?)?"), (_, p) => addTopic(p, "weather")],   // "how hot will it be in nyc" (Dec 30)
  [/^(?:(?:will|is) it (?:going to )?(?:be |get )?)?(?:hot|warm|cold|freezing)(?=\s+(?:in|today|tonight|tomorrow)(?:\s|$|[,;?!.]))/i, (_, p) => addTopic(p, "weather")],   // "hot in miami" (Dec 31)
  [/^will it(?=\s+(?:hit|reach|be|get|go)\s)/i, () => null],   // "will it hit 80 degrees in miami"
  // Dec 30: none of these found a bet, and Today answered "inflation rate" with the Fed's. The titles say "CPI YoY in December"
  [re("(?:annual|yearly) inflation(?: rate)?|inflation (?:rates?|reports?|numbers?|data)|consumer prices?(?! index)"), (_, p) => addTopic(p, "finance.inflation")],
  [re("(?:cpi|consumer price index)(?: (?:reports?|numbers?|data|index))?"), (_, p) => said(p, "cpi")],
  [re("jobs? (?:report|numbers)"), (_, p) => addTopic(p, "finance.jobs")],
  [re("shut(?:s|ting)? down"), (_, p) => said(p, "shutdown")],
  // the Oscars' and Grammys' own names: "best" was taken as "best return first", which left "picture" (Dec 30)
  [re("(?:best|top) (?:movie|film)(?: of the year)?|(?:movie|film) awards?"), (m, p) => said(p, /award/i.test(m[0]) ? "oscar" : "best picture")],   // the Oscar's name (Dec 31)
  [re("best (?:picture|actor|actress|director|supporting actor|supporting actress|original score|original song|original screenplay|adapted screenplay|animated feature|animated film|new artist|international feature|documentary|visual effects|song|album|movie|film|drama|comedy)"), (m, p) => said(p, m[0].toLowerCase())],
  // "lakers next game", "next chiefs game": the bets open are the next game's, and no title says "next". Not "next president", or a game's name
  [/^next(?=\s+(?:\S+\s+){0,3}(?:games?|match|matches|fights?)(?:\s|$|[,;?!.]))/i, () => null],
  // "same game parlay", "3 leg parlay": how a parlay is asked for, not a bet's name (Dec 30)
  [/^(?:same[- ]game|\d{1,2}[- ]?(?:legs?|teams?|picks?))(?=\s+parlays?(?:\s|$|[,;?!.]))/i, () => null],
  [re("(?:bets?|picks?) of the (?:day|week|night)|top (?:\\d+ )?(?:bets|picks)"), () => null],
  [re(BOWL_NAMES), (_, p) => addTopic(p, "sports.cfb")],   // the label says what is listed: college football, not that one game
  // "most likely to win" listed coaches to be fired, at 99% (Jan 2): the teams to win, as "favorites" has them. Before a prize ("… the super bowl") only the asking is dropped
  [re("(?:who(?:['’]?s| is| are)? )?(?:the )?(?:most likely|likeliest) (?:to win|winners?)(?= (?:today|tonight|tomorrow|this week|this weekend|now|right now|on (?:sun|mon|tues|wednes|thurs|fri|satur)day)|\\s*[?!.]*$)"), (_, p) => ((p.side = "favorite"), { kind: "side" as const, label: "Favorites" })],
  [/^(?:who(?:['’]?s| is) )?(?:the )?(?:most likely|likeliest) to (?=win )/i, () => null],
  // "nfl upsets", "upset picks": the underdogs (Dec 30: All bets found none, Today listed every bet). "Bills upset Chiefs" is who wins
  [re("upsets|upset (?:picks?|bets?|alerts?|specials?|watch)"), (_, p) => ((p.side = "underdog"), { kind: "side" as const, label: "Underdogs" })],
  // Dec 31: "nba overs", "player points", "lakers win it all" and "will btc go up" found nothing
  // "ravens cover", "ravens won't cover": "to cover" was read and this taken for a misspelt "over" (Jan 1). A magazine's or an album's is the word
  [/^covers?(?:\s+the\s+spread)?[?!.]*$/i, (_, p) => (!p.text.length || /^(?:magazine|album|song|time|vogue|sports illustrated|game)$/.test(p.text.at(-1)!) ? said(p, "cover")
    : (addType(p, "spreads"), { kind: "type" as const, label: "Spreads" }))],
  [re("(overs|unders)"), (m, p) => (addType(p, "totals"), said(p, m[1]!.toLowerCase().slice(0, -1)))],
  [/^players?(?=\s+(?:points|pts|rebounds|assists|threes|3s|yards|touchdowns|tds|goals|shots|strikeouts|hits|home runs|receptions)(?:\s|$|[,;?!.]))/i, (_, p) => (addType(p, "props"), { kind: "type" as const, label: "Props" })],
  [re("(?:number (?:1|one)|#1|no\\.? ?1) songs?"), (_, p) => said(p, "top song")],   // Dec 31
  [re("(?:(?:number (?:1|one)|#1|no\\.? ?1|top) (?:shows? |movies? |films? )?on|most watched (?:shows? )?on) netflix"), (_, p) => said(p, "top netflix")],   // Kalshi: "Top US Netflix Show this week?"
  [re(`(?:the )?stock market(?: ${WAY})?`), (_, p) => addTopic(p, "finance.daily-close")],   // the S&P's and the Nasdaq's daily bets; "stocks" is single companies
  [re("(?:wins? |winning )it all"), (_, p) => said(p, "champion")],
  [/^(?:go|goes|going)(?=\s+(?:up|down)(?:\s|$|[,;?!.]))/i, () => null],
  [re("ufc main (?:event|card)s?"), (_, p) => addTopic(p, "sports.ufc")],
  [re("nfl champions?"), (_, p) => said(p, "super bowl")],
  // Dec 30: "nhl champion" listed the Super Bowl's teams. Kalshi writes "Stanley Cup® Final Winner"
  [re("(?:nhl|hockey) (?:champions?|championships?|title)(?: winners?)?"), (_, p) => said(p, "stanley cup")],
  [re("(?:it )?snow(?:s|ing|fall)?"), (_, p) => said(p, "snow", "weather.precipitation")],
  [re("(?:it )?rain(?:s|ing)?"), (_, p) => addTopic(p, "weather.precipitation")],
  [/^next (?:us |u\.s\. |american )?president(?: of (?:the )?(?:united states|usa?|u\.s\.|america))?(?=[?!.\s]*$)/i, (_, p) => said(p, "next presidential election")],
  [new RegExp(`^(?:${MONEY_WAY.source.slice(2)})`, "i"), () => null],
];

/** Dec 26: a number in a search about the economy is part of the bet, not a win chance: "fed cut 0.25%" read as "chance 0%+" and listed only
 *  "Not Cut", "unemployment above 4.5%" as "chance 4%+". Kalshi writes a rate move as "Cut 25bps". A number too big to be a rate stays a chance. */
const FED = /\b(?:fed|fomc|rates?|cuts?|hikes?|bps|basis points?)\b|\dbps\b/i, STAT = /\b(?:cpi|inflation|unemployment|jobless|gdp|mortgages?|yields?|fed|fomc|rates?|growth)\b/i;
const SHARE = /\b(?:approval|vote|votes|tariffs?|participation)\b/i;
const FED_MOVE = /^(?:by )?(?:(\d{1,3})\+?\s?(?:bps?|basis points?)|(quarter|half)(?:[ -]| of a )(?:a )?(?:percentage )?point|0?(\.\d{1,2})\s?(?:%|percent)?)(?=\s|$|[,;?!.])/i;
const FED_HOLD = /^(?:no (?:rate )?(?:change|move)s?|unchanged|(?:the )?same)(?=\s|$|[,;?!.])/i;
const AMOUNT = /^(?:(?:over|above|under|below|more than|less than|at least|at most)\s+)?(\d+(?:\.\d+)?)\s?(?:%|percent)(?:\s*\+|\s+or (?:more|above|less|below|higher|lower))?(?!\s*(?:chance|likely|return|roi|profit|to win))(?=\s|$|[,;?!.])/i;
/** "inflation over 3.2", "unemployment above 4.5": the sign left out (Dec 30: on Today "over" had to be in the title, which says Above). */
const BARE_AMOUNT = /^(?:over|above|under|below|more than|less than|at least|at most)\s+(\d{1,2}\.\d+)(?=\s|$|[,;?!])/i;
/** A rate that isn't the Fed's: "inflation rate 0.3%" is a level, not a move of 30 bps. */
const OTHER_RATE = /\b(?:inflation|cpi|unemployment|jobless|mortgages?)\b/i;
function economy(rest: string, raw: string): { word: string; raw: string } | undefined {
  if (FED.test(raw) && !OTHER_RATE.test(raw)) {
    const m = FED_MOVE.exec(rest);
    if (m) return { word: `${m[1] ?? (m[2] ? (/^q/i.test(m[2]) ? 25 : 50) : Math.round(+m[3]! * 100))}bps`, raw: m[0] };
    const hold = /\b(?:fed|fomc|rates?)\b/i.test(raw) && FED_HOLD.exec(rest);
    if (hold) return { word: "hold", raw: hold[0] };
  }
  const n = AMOUNT.exec(rest) ?? (STAT.test(raw) ? BARE_AMOUNT.exec(rest) : null);
  return n && (SHARE.test(raw) || (STAT.test(raw) && +n[1]! < 20)) ? { word: n[1]!, raw: n[0] } : undefined;
}

const WORD_RULES: Rule[] = [
  ...SAID,
  phraseRule(Object.keys(NFL_NIGHTS), (w, p, c) => {
    const day = NFL_NIGHTS[w]!;
    addTopic(p, "sports.nfl");
    p.closes = timeWindow(day, c.now, c.tz);
    return { kind: "time", label: `NFL, ${title(day)}` };
  }),
  phraseRule(Object.keys(TIME_WORDS), (w, p, c) => {
    const [kind, label] = TIME_WORDS[w]!;
    p.closes = timeWindow(kind, c.now, c.tz);
    return { kind: "time", label };
  }),
  phraseRule(Object.keys(PHRASES), (w, p) => PHRASES[w]!(p)),
  phraseRule(Object.keys(TOPIC_ALIASES), (w, p) => {
    const chip = addTopic(p, TOPIC_ALIASES[w]!), college = COLLEGE_TOO[w];
    if (!college) return chip;
    addTopic(p, college);
    return { ...chip, label: title(w) };
  }),
];
/** Topics that are one company with a stock. */
const COMPANY: Record<string, string> = { "tech.nvda": "Nvidia", "tech.google": "Google" };
/** "world cup", "world series": a name, not the World topic, which "world" on its own still is. */
const WORLD = /^world(?=\s+\S)/i;

const LETTER_PAIR = /^([a-z])\s?(?:&|\band\b)\s?([a-z])(?!\S)/i;

export function parse(q: string, ctx: ParseCtx = {}): ParsedQuery {
  const c: Required<ParseCtx> = { cities: ctx.cities ?? [], now: ctx.now ?? Date.now(), tz: ctx.tz ?? "UTC", asNames: !!ctx.asNames, asWords: !!ctx.asWords };
  const p: ParsedQuery = { text: [], chips: [], liftsLongShotFloor: false };
  const raw = q.replace(/\s+/g, " ").trim();
  if (!raw) return p;
  const link = SLUG_URL.exec(raw);
  if (link) {
    p.chips.push({ kind: "link", label: "Polymarket link", raw });
    return p;
  }

  // Text aliases and cities: whole-word phrases, longest first. Cities come from the data (weather questions).
  const cities = c.cities.map((x) => x.toLowerCase()).filter((x) => x.length > 2);
  const textRule = phraseRule([...Object.keys(TEXT_ALIASES), ...Object.keys(CONTEXT_ALIASES), ...cities], () => null);
  const rules = [...RULES, ...(c.asNames ? WORD_RULES.slice(0, -1) : WORD_RULES)];   // the last rule is the topics
  let rest = plainLines(raw);
  let city: string | null = null;
  let textChip: Chip | null = null;
  let hours: Hours | undefined;
  const pushText = (words: string, rawWords: string) => {
    p.text.push(...words.toLowerCase().split(" "));
    if (textChip) {
      textChip.raw += " " + rawWords;
      textChip.label += " " + title(words);
    } else p.chips.push((textChip = { kind: "text", label: title(words), raw: rawWords }));
  };

  let read: Window | undefined;
  const bothDays = () => { if (p.closes !== read) read = p.closes = read && p.closes ? together(read, p.closes) : p.closes; };
  outer: while (rest) {
    bothDays();
    const world = WORLD.exec(rest);
    if (world) {
      pushText("world", world[0]);
      rest = rest.slice(world[0].length).trimStart();
      continue;
    }
    const period = c.asWords || /\b(?:before|after|until|till|through|since)$/i.test(raw.slice(0, raw.length - rest.length).trimEnd()) ? null : PERIOD.exec(rest), then = period && periodWindow(period, c.now, c.tz);
    if (then) {
      p.closes = { from: then.from, to: then.to };
      p.chips.push({ kind: "time", label: then.label, raw: period![0] });
      textChip = null;
      rest = rest.slice(period![0].length).trimStart();
      continue;
    }
    const date = c.asWords || /^\d+\/\d+\s+(?:odds|payouts?|on my)/i.test(rest) || DEADLINE.test(raw.slice(0, raw.length - rest.length).trimEnd()) ? null : DATE.exec(rest), on = date && dateWindow(date, c.now, c.tz);
    if (on) {
      p.closes = { from: on.from, to: on.to };
      p.chips.push({ kind: "time", label: on.label, raw: date![0] });
      textChip = null;
      rest = rest.slice(date![0].length).trimStart();
      continue;
    }
    const part = c.asWords ? null : PART.exec(rest), clock = part || c.asWords ? null : CLOCK.exec(rest), before = raw.slice(0, raw.length - rest.length).trimEnd();
    if (part) {
      const typed = part.groups!.day, day = typed && (/^to/i.test(typed) ? typed.toLowerCase() : weekday(typed)), name = part.groups!.part!.toLowerCase();
      if (day) p.closes = part.groups!.next ? weekdayWindow(day, true, c.now, c.tz) : timeWindow(day, c.now, c.tz);
      hours = { from: PARTS[name]![0], to: PARTS[name]![1] };
      p.chips.push({ kind: "time", label: `Closes ${day ? `${title(day)} ` : /^this/i.test(part[0]) ? "this " : "in the "}${name}`, raw: part[0] });
      textChip = null;
      rest = rest.slice(part[0].length).trimStart();
      continue;
    }
    const named = c.asWords ? null : DAY_WORD.exec(rest), g = named?.groups;
    if (named && (g!.full || (g!.which && !/^on$/i.test(g!.which)) || (DAY_BESIDE.test(raw) && !SUN_TEAM.test(raw)))) {
      const { label, ...on } = weekdayWindow(weekday(g!.full ?? g!.short!), /^next$/i.test(g!.which ?? ""), c.now, c.tz);
      p.closes = on;
      p.chips.push({ kind: "time", label, raw: named[0] });
      textChip = null;
      rest = rest.slice(named[0].length).trimStart();
      continue;
    }
    const time = clock && clockHours(clock, before);
    if (time) {
      hours = time;
      p.chips.push({ kind: "time", label: time.label, raw: clock![0] });
      textChip = null;
      rest = rest.slice(clock![0].length).trimStart();
      continue;
    }
    const wk = c.asWords || OTHER_LEAGUE.test(raw) ? null : NFL_WEEK.exec(rest), round = wk?.[2] && (/^w/i.test(wk[2]) ? 19 : 20), soon = wk && nflWeek(round || +wk[1]!, c.now, c.tz), week = soon && round && soon.from > c.now + ROUND_AHEAD * D ? null : soon;
    if (week) {
      addTopic(p, "sports.nfl");
      p.closes = week;
      p.chips.push({ kind: "time", label: round ? `NFL, ${round === 19 ? "wild card" : "divisional"} round` : `NFL, week ${wk![1]}`, raw: wk![0] });
      textChip = null;
      rest = rest.slice(wk![0].length).trimStart();
      continue;
    }
    // "nba 2 to 1": odds, when no name or "score" was typed before it ("arsenal 2 to 1" may be how a game ends)
    const odds = c.asWords || p.text.length ? null : TO_ONE.exec(rest);
    if (odds) {
      p.chips.push({ ...approxPays(p, 1 + +odds[1]!), raw: odds[0] });
      rest = rest.slice(odds[0].length).trimStart();
      continue;
    }
    const amount = economy(rest, raw);
    if (amount) {
      pushText(amount.word, amount.raw);
      rest = rest.slice(amount.raw.length).trimStart();
      continue;
    }
    for (const [rx, fn] of rules) {
      const m = rx.exec(rest);
      if (!m) continue;
      const chip = fn(m, p, c);
      if (chip) {
        p.chips.push({ ...chip, raw: m[0] });
        textChip = null;
      }
      rest = rest.slice(m[0].length).trimStart();
      continue outer;
    }
    const t = textRule[0].exec(rest);
    if (t) {
      const w = t[1]!.toLowerCase();
      const words = TEXT_ALIASES[w] ?? w;
      if (cities.some((x) => x === words || x.startsWith(words + " "))) city = words;   // nyc → "new york" ⊂ "new york city"
      pushText(words, t[0]);
      rest = rest.slice(t[0].length).trimStart();
      continue;
    }
    const pair = LETTER_PAIR.exec(rest);   // "s & p": "&" and "and" are dropped below, which left any s and any p
    if (pair) {
      pushText(`${pair[1]}&${pair[2]}`, pair[0]);
      rest = rest.slice(pair[0].length).trimStart();
      continue;
    }
    const word = /^\S+/.exec(rest)![0];
    rest = rest.slice(word.length).trimStart();
    const clean = word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (!clean || STOP.has(word.toLowerCase()) || STOP.has(clean)) continue;
    if (/^(?:schedules?|slate|lines)$/.test(clean) && p.topics?.some((t) => t.startsWith("sports."))) continue;   // "nba schedule": its games
    pushText(clean, word);
  }

  bothDays();
  if (hours) p.closes = onDay(hours, p.closes, c.now, hours.tz || c.tz);
  else if (p.closes && p.topics?.length && p.topics.every((t) => t.startsWith("weather"))) p.closes = weatherDay(p.closes, c.now, c.tz);
  // "games tonight", "matches this weekend": sports, and "live games", "games starting soon"; "who is playing tonight" began with rain in Seattle (Jan 1). The word was only left out, and the list began with Bitcoin (Dec 31)
  const games = (p.closes || p.sort?.key === "closes") && !p.topics && !p.text.length && !p.marketTypes ? /\b(?:games?|matches|playing|plays)\b/i.exec(raw) : null;
  if (games) {
    addTopic(p, "sports");
    p.chips.push({ kind: "topic", label: "Sports", raw: games[0] });
  }
  // "who wins tonight" began with "both teams to score" (Jan 2): the winners of that day's games, in any sport or the one named
  const wins = p.closes && !p.text.length && !p.marketTypes && !p.periods && (p.topics ?? []).every((t) => t.startsWith("sports")) ? /\bwho(?:['’]?s| is| will)?(?: going to| gonna)? win(?:s|ning)?\b/i.exec(raw) : null;
  if (wins) {
    if (!p.topics) addTopic(p, "sports");
    addType(p, "moneyline");
    p.chips.push({ kind: "type", label: "Who wins", raw: wins[0] });
  }
  // no sport and no team named: the games people trade most first, not a game-award vote that ends that night
  if (wins && !p.sort && p.topics?.length === 1 && p.topics[0] === "sports") p.sort = { key: "volume", dir: "desc" };
  // A company is a word of the title, not a topic: "nvidia stock" listed every company's, and "nvidia" none, with 84 bets that name it (Dec 31)
  if (p.topics) for (const x of p.chips) {
    const id = x.kind === "topic" && Object.keys(COMPANY).find((k) => COMPANY[k] === x.label);
    if (!id || !p.topics?.includes(id)) continue;
    p.topics = p.topics.filter((t) => t !== id);
    if (!p.topics.length) delete p.topics;
    p.text.unshift(x.label.toLowerCase());
    x.kind = "text";
  }
  // "how many tweets": tweets are a topic, and "how many" was looked for by itself (Dec 31)
  if (p.topics && p.text.join(" ") === "how many") { p.text = []; p.chips = p.chips.filter((x) => x.kind !== "text"); }
  // "make the playoffs" began with Counter-Strike's, and "afc champion" with AFC Wrexham of England's Championship (Dec 31)
  if (!p.topics) {
    if (p.text.some((w) => /^play-?offs?$/.test(w))) p.topics = PLAYOFFS;
    else if (p.text.some((w) => /^[an]fc$/.test(w)) && p.text.some((w) => /^(?:champion(?:ship)?|title)$/.test(w))) p.topics = ["sports.nfl"];
  }
  // "nhl goals" listed soccer on Today (Dec 30): with another sport named, it is a word of the title ("Edmonton at Dallas: Goals")
  const goals = p.chips.findIndex((x) => x.kind === "topic" && /^goals\b/i.test(x.raw));
  if (goals >= 0 && p.topics!.some((t) => t.startsWith("sports.") && !t.startsWith("sports.soccer"))) {
    p.topics = p.topics!.filter((t) => t !== "sports.soccer");
    p.text.push("goals");
    p.chips[goals] = { kind: "text", label: "Goals", raw: p.chips[goals]!.raw };
  }
  // "premier league over 2.5 goals" began with Monaco against Nice (Jan 1): "goals" is all of soccer, and topics add up. The one inside another is what was meant
  if (p.topics && p.topics.length > 1) p.topics = p.topics.filter((t) => !p.topics!.some((x) => x.startsWith(`${t}.`)));
  // "epl champion": a soccer league's is its "Winner" at Kalshi, which spelling.ts finds by "title" (Dec 30: it found nothing)
  if (p.topics?.some((t) => /^sports\.soccer\.(?!ucl)/.test(t))) p.text = p.text.map((w) => (/^champion(?:s|ship)?$/.test(w) ? "title" : w));
  // "spurs": San Antonio when the query is about the NBA, else both teams that go by it.
  for (const [w, a] of Object.entries(CONTEXT_ALIASES)) {
    const i = p.text.indexOf(w);
    if (i < 0) continue;
    const to = Object.entries(a.byTopic).find(([id]) => p.topics?.includes(id))?.[1] ?? a.default;
    p.text.splice(i, 1, ...to.split(" "));
    for (const ch of p.chips) if (ch.kind === "text") ch.label = ch.label.replace(new RegExp(`\\b${w}\\b`, "i"), title(to));
  }
  // A city on its own ("london", "nyc weather") means weather; "new york giants" does not, nor does a city with teams of its own ("chicago", Jan 2).
  if (city && (p.topics?.length || !TEAM_CITY.test(city)) && (!p.topics || p.topics.every((id) => id.startsWith("weather"))) && p.text.join(" ") === city) {
    if (!p.topics?.length) addTopic(p, "weather");
    for (const ch of p.chips) if (ch.kind === "text") ch.label = `City: ${title(city)}`;
  }

  p.liftsLongShotFloor = (p.pays?.[0] ?? 0) >= 2.5 || (p.price?.[1] ?? 1) <= 0.4 || (p.chance?.[1] ?? 1) <= 0.4;
  return p;
}

/** One line for the dropdown and chips: "Barcelona · Pays ~3x · Return 10%+". */
export const describe = (p: Pick<ParsedQuery, "chips">) => p.chips.map((c) => c.label).join(" · ");

/** q with one chip's words cut out. */
export const removeChip = (q: string, chip: Chip) => {
  const flat = q.replace(/\s+/g, " ").trim();
  const i = flat.toLowerCase().indexOf(chip.raw.toLowerCase());
  return (i < 0 ? flat : flat.slice(0, i) + flat.slice(i + chip.raw.length)).replace(/\s+/g, " ").trim();
};

/**
 * Merge a parsed query into the normal filter system. Filters set explicitly (pills, URL) win over typed words;
 * side and sort only take the typed value while they are at their defaults. `scanMs` = when hours_to_close was
 * measured (store.meta.scanned_at), so "closes today" lines up with the data.
 */
export function toFilterState(p: ParsedQuery, base: FilterState, scanMs = Date.now()): FilterState {
  const f: FilterState = { ...base };
  const set = <K extends keyof FilterState>(k: K, v: FilterState[K] | undefined) => {
    if (v !== undefined && f[k] === undefined) f[k] = v;
  };
  if (p.pays) {
    set("pays_min", p.pays[0] > 1 ? p.pays[0] : undefined);
    set("pays_max", Number.isFinite(p.pays[1]) ? p.pays[1] : undefined);
  }
  if (p.price) {
    set("price_min", p.price[0] > 0 ? p.price[0] : undefined);
    set("price_max", p.price[1] < 1 ? p.price[1] : undefined);
  }
  if (p.chance) {
    set("win_prob_min", p.chance[0]);
    set("win_prob_max", p.chance[1] < 1 ? p.chance[1] : undefined);
  }
  if (p.liftsLongShotFloor) set("win_prob_min", 0);
  set("roi_min", p.roiMin);
  if (p.closes) {
    const after = (p.closes.from - scanMs) / H;
    set("closes_after_h", after > 0.05 ? r2(after) : undefined);
    set("closes_within_h", r2((p.closes.to - scanMs) / H));
  }
  if (p.side && base.side === "best") f.side = p.side;
  if (p.marketTypes) set("market_types", p.marketTypes);
  if (p.periods) set("periods", p.periods);
  if (p.topics) f.topics = [...new Set([...(base.topics ?? []), ...p.topics])];
  if (p.sort && base.sort.key === "roi" && base.sort.dir === "desc") f.sort = p.sort;
  return f;
}

// ---- honest fallback (docs/13 § No exact match) -------------------------------------------------------------------
export const RELAX_STEPS = ["return", "pays", "time", "text"] as const;
export type RelaxStep = (typeof RELAX_STEPS)[number];

/** Words that mean nothing without their topic: "fed rate cut" listed "Will Trump cut corporate taxes", and "nba champion" the NFC East and darts (Dec 31). */
const ANY_TOPICS_WORD = /^(?:champ(?:ion)?s?|championships?|titles?|finals?|playoffs?|winners?|futures?|cuts?|cutting|hikes?|hiking|raises?|rates?|decisions?|meetings?|odds)$/i;
/** What is left when the topic is taken out is only a number: "100k", "above $90,000". */
const AMOUNT_ONLY = /^(?:(?:above|over|below|under|at|to|hits?|hitting|reach(?:es)?|goes)\s+)*\$?\d[\d,.]*\s?[kmb]?$/i;
const MONTH_OR_YEAR = /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|20\d\d)$/i;
/** The query with one more step relaxed, or null when that step changes nothing. */
export function relax(p: ParsedQuery, step: RelaxStep): ParsedQuery | null {
  const drop = (kinds: ChipKind[]) => p.chips.filter((c) => !kinds.includes(c.kind));
  switch (step) {
    case "return":
      return p.roiMin === undefined ? null : { ...p, roiMin: undefined, chips: drop(["return"]) };
    case "pays": {
      if (!p.pays) return null;
      const w: [number, number] = [r2(Math.max(1, p.pays[0] * 0.7)), Number.isFinite(p.pays[1]) ? r2(p.pays[1] * 1.3) : Infinity];
      const label = Number.isFinite(w[1]) ? `Pays ${r2(w[0])}–${xs(w[1])}` : `Pays ${xs(w[0])}+`;
      return { ...p, pays: w, chips: p.chips.map((c) => (c.kind === "pays" ? { ...c, label } : c)) };
    }
    case "time":
      if (!p.closes) return null;
      // "thursday night football" is one piece, "NFL, Thursday": without the day it is still the NFL, and the notice said "every match" (Jan 2)
      return { ...p, closes: undefined, chips: [...(p.chips.some((c) => c.kind === "time" && /^NFL, /.test(c.label)) && !p.chips.some((c) => c.label === "NFL") ? [{ kind: "topic" as const, label: "NFL", raw: "" }] : []), ...drop(["time"])] };
    case "text":
      if (!p.text.length) return null;
      // "jobs january" with no such bet: the jobs bets there are, not bitcoin's and the Fed's in January (Dec 30)
      // "bitcoin 100k" listed "Will the US add between 75k and 100k jobs", and "bitcoin 90k" nothing (Dec 31): the Bitcoin bets there are
      if (p.topics?.length && (p.text.every((w) => MONTH_OR_YEAR.test(w)) || AMOUNT_ONLY.test(p.text.join(" ")) || p.text.every((w) => ANY_TOPICS_WORD.test(w)))) return { ...p, text: [], chips: drop(["text"]) };
      // the words are all that was typed ("afc champion", whose topic is ours): "Showing Afc Champion instead" listed AFC Wrexham (Dec 31)
      if (p.chips.every((c) => c.kind === "text")) return null;
      return { text: p.text, chips: p.chips.filter((c) => c.kind === "text"), liftsLongShotFloor: false };
  }
}

/** Banner: "No bets match all of Barcelona · Pays ~3x · Return 10%+ right now. Showing Barcelona · Pays 2–4x instead, best first." */
export const relaxedNote = (orig: ParsedQuery, shown: ParsedQuery) =>
  `No bets match all of ${describe(orig).replace("NFL · NFL, ", "NFL, ")} right now. Showing ${describe(shown) || "every match"} instead, best first.`;
