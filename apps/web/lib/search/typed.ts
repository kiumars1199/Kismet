// A line as people type or paste it, written the one way the searches read it (Dec 28): "colts -3½", "colts –3.5" (a long dash, as copied from a
// sportsbook), "over 45,5" (a decimal comma) and "colts o45.5" each found nothing in at least one search. Text without a number is returned as it is.
const HALF = /(\d\s?)?½/g;
const COMMA_HALF = /(^|[^\d,.])(\d{1,3}),5(?![\d,])/g;   // "45,5"; not "1,500" or "chiefs 3,56"
const HALF_K = /\b(\d{1,3}\.\d{1,2})k\b/gi;              // "62.5k" is $62,500 in a title (Jan 1)
const LONG_DASH = /(^|\s)[–—‒](?=\s?\d)/g;               // not the one inside "2026–27"
const O_U = /(^|\s)([ou])\s?(?=\d{1,3}\.5(?:\s|$))/gi;    // only with a half: "u20" is a soccer age group

// Said in words (Dec 28): "colts plus 7", "bengals minus 7" and "curry less than 30" found nothing. Not "by more than 7" (lib/check/spread.ts reads it), and
// "less than 30" only where it ends the search or a player's number follows: "closes in less than 2 hours" is a time.
const PLUS_MINUS = /(\s)(plus|minus)\s+(?=\d{1,2}(?:\.\d)?(?:\s|$)|\d{3,4}(?:\s|$))/gi;
const THAN = /(^|\s)(by )?(less|fewer|more) than (?=\d{1,3}(?:\.\d)?(?:\s*$|\s+(?:points?|pts|(?:rushing |receiving |passing )?(?:yards?|yds)|rebounds?|assists?|goals?|runs?|threes|catches|receptions|strikeouts?|hits|touchdowns?|tds?)\b))/gi;

export function plainLines(q: string): string {
  if (!/[\d½]/.test(q)) return q;
  const out = q.replace(HALF, (_, n?: string) => `${n?.trim() ?? "0"}.5`).replace(COMMA_HALF, "$1$2.5").replace(LONG_DASH, "$1-").replace(HALF_K, (_, n: string) => String(Math.round(Number(n) * 1000)))
    .replace(O_U, (_, before: string, w: string) => `${before}${w.toLowerCase() === "o" ? "over" : "under"} `)
    .replace(PLUS_MINUS, (_, gap: string, w: string) => `${gap}${w.toLowerCase() === "plus" ? "+" : "-"}`)
    .replace(THAN, (all, gap: string, by: string | undefined, w: string) => (by ? all : `${gap}${w.toLowerCase() === "more" ? "over " : "under "}`));
  return out.length > 120 ? q : out;   // "over" for "o" must not make a search longer than one may be (FilterState q)
}
