// A line as people type or paste it, written the one way the searches read it (Dec 28): "colts -3½", "colts –3.5" (a long dash, as copied from a
// sportsbook), "over 45,5" (a decimal comma) and "colts o45.5" each found nothing in at least one search. Text without a number is returned as it is.
const HALF = /(\d\s?)?½/g;
const COMMA_HALF = /(^|[^\d,.])(\d{1,3}),5(?![\d,])/g;   // "45,5"; not "1,500" or "chiefs 3,56"
const SPACED_SCORE = /(\s\d{1,2})\s+[-–]\s+(?=\d{1,2}(?:\s|$))/g;   // "arsenal 2 - 0" is a score, not a spread of 0 (Jan 2)
const HALF_K = /\b(\d{1,3}\.\d{1,2})k\b/gi;              // "62.5k" is $62,500 in a title (Jan 1)
const LONG_DASH = /(^|\s)[–—‒](?=\s?\d)/g;               // not the one inside "2026–27"
const O_U = /(^|\s)([ou])\s?(?=\d{1,3}\.5(?:\s|$))/gi;    // only with a half: "u20" is a soccer age group

// Said in words (Dec 28): "colts plus 7", "bengals minus 7" and "curry less than 30" found nothing. "by more than 7" is MARGIN below, and
// "less than 30" only where it ends the search or a player's number follows: "closes in less than 2 hours" is a time.
const PLUS_MINUS = /(\s)(plus|minus)\s+(?=\d{1,2}(?:\.\d)?(?:\s|$)|\d{3,4}(?:\s|$))/gi;
const THAN = /(^|\s)(by )?(less|fewer|more) than (?=\d{1,3}(?:\.\d)?(?:\s*$|\s+(?:points?|pts|(?:rushing |receiving |passing )?(?:yards?|yds)|rebounds?|assists?|goals?|runs?|threes|catches|receptions|strikeouts?|hits|touchdowns?|tds?)\b))/gi;

// A margin in words (Jan 1): "chiefs by more than 7" and "lakers win by double digits" found nothing, and "lakers by 10" was Polymarket's 11 or more: the
// words were looked for in its titles, which say "(-9.5)". 10 or more is -9.5 and more than 10 is -10.5, as lib/check/spread.ts reads them. Only where the number
// ends the search or points or a part of the game follow: "by 20 january" is a date. To lose by 3, and "not by 10", are left to the words, and so is "a vs b by 8" (by whom?).
const MARGIN = /\s(?:(?:to )?wins? |winning )?by (over |more than |at least )?(?:(\d{1,2}(?:\.\d)?)\+?(?: or more)?|double[ -]digits?|(?:a|an|one|1|two|2|three|3) (?:touchdowns?|tds?)|a field goal)(?: (?:points?|pts|goals?|runs?)(?: or more)?)?(?=\s*$|\s+(?:in |at )?(?:the )?(?:1st|first|2nd|second|3rd|third|4th|fourth|half|h1|h2|q[1-4]|1h|2h|[1-4]q)\b)/i;
/** "chiefs by a touchdown" listed who scores the first one, and "by a field goal" found nothing (Jan 2): 7 or more, and 3 or more. */
const inWords = (all: string): number => (/field goal/i.test(all) ? 3 : /\b(?:touchdowns?|tds?)\b/i.test(all) ? 7 * (/\b(?:two|2)\b/i.test(all) ? 2 : /\b(?:three|3)\b/i.test(all) ? 3 : 1) : 10);
const NO_MARGIN = /\b(?:not|won['’]?t|under|less|fewer|los(?:e|es|ing)|vs?|versus)\b|@|\bby\b.*\bby\b/i;
const margin = (q: string): string => (NO_MARGIN.test(q) ? q : q.replace(MARGIN, (all, than: string | undefined, d: string | undefined) => {
  const n = d === undefined ? inWords(all) : Number(d), line = !Number.isInteger(n) ? n : /over|more/i.test(than ?? "") ? n + 0.5 : n - 0.5;
  return line < 1 ? all : ` -${line}`;   // no spread is "by 1 or more": that is to win
}));

/** "chiefs alternate spread" found nothing (Jan 2): every line is listed here, and no title says which is the main one. */
const ALT = /\b(?:alt|alternate|alternative)\s+(?=(?:spread|total|line|point)s?\b)/gi;
/** "how many points will the chiefs score" and "chiefs to score 24 points" found nothing (Jan 2): "score" is in no such title. */
const HOW_MANY = /^how many points (?:will|do|does|can) (?:the )?(.+?) (?:score|get|have|put up)(?= |\?|$)/i, TO_SCORE = /\s(?:(?:to|will) )?scores?(?=\s(?:(?:over|under|at least|more than|less than) )?\d{1,3}(?:\.\d)?\+?(?: or more)? (?:points|pts)\b)/i;

export function plainLines(typed: string): string {
  const q = typed.replace(ALT, "").replace(HOW_MANY, "$1 points").replace(TO_SCORE, "");
  if (!/[\d½]/.test(q)) return margin(q);
  const out = margin(q.replace(HALF, (_, n?: string) => `${n?.trim() ?? "0"}.5`)).replace(COMMA_HALF, "$1$2.5").replace(SPACED_SCORE, "$1-").replace(LONG_DASH, "$1-").replace(HALF_K, (_, n: string) => String(Math.round(Number(n) * 1000)))
    .replace(O_U, (_, before: string, w: string) => `${before}${w.toLowerCase() === "o" ? "over" : "under"} `)
    .replace(PLUS_MINUS, (_, gap: string, w: string) => `${gap}${w.toLowerCase() === "plus" ? "+" : "-"}`)
    .replace(THAN, (all, gap: string, by: string | undefined, w: string) => (by ? all : `${gap}${w.toLowerCase() === "more" ? "over " : "under "}`));
  return out.length > 120 ? q : out;   // "over" for "o" must not make a search longer than one may be (FilterState q)
}
