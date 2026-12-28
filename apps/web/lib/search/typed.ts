// A line as people type or paste it, written the one way the searches read it (Dec 28): "colts -3½", "colts –3.5" (a long dash, as copied from a
// sportsbook), "over 45,5" (a decimal comma) and "colts o45.5" each found nothing in at least one search. Text without a number is returned as it is.
const HALF = /(\d\s?)?½/g;
const COMMA_HALF = /(^|[^\d,.])(\d{1,3}),5(?![\d,])/g;   // "45,5"; not "1,500" or "chiefs 3,56"
const LONG_DASH = /(^|\s)[–—‒](?=\s?\d)/g;               // not the one inside "2026–27"
const O_U = /(^|\s)([ou])\s?(?=\d{1,3}\.5(?:\s|$))/gi;    // only with a half: "u20" is a soccer age group

export function plainLines(q: string): string {
  if (!/[\d½]/.test(q)) return q;
  const out = q.replace(HALF, (_, n?: string) => `${n?.trim() ?? "0"}.5`).replace(COMMA_HALF, "$1$2.5").replace(LONG_DASH, "$1-")
    .replace(O_U, (_, before: string, w: string) => `${before}${w.toLowerCase() === "o" ? "over" : "under"} `);
  return out.length > 120 ? q : out;   // "over" for "o" must not make a search longer than one may be (FilterState q)
}
