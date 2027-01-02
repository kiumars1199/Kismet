// A price as people type it ("bitcoin 92000", "s&p over 6,850", "btc $92.5k"), and how near a Kalshi bet's own number is to it. Shared by Check a bet
// (lib/check/kalshi-find.ts) and All bets (lib/data/kalshi-index.ts). No data loading here.

/** "$92,000 or above", "Above 3,000": the number a bet's label turns on. */
const PRICE = /\$?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{3,}(?:\.\d+)?)/;
/** One typed: "92,500", "$6850", "92.5k". Not odds ("+200") nor a percent. */
const TYPED = /(?<![\w.,$+\-−])\$?(?:(\d{1,3}(?:,\d{3})+|\d{3,})(\.\d+)?(?![\w%])|(\d{2,3}(?:\.\d+)?)k\b)/gi;

/** What a typed price asks for. `way`: over or under was said; `rest`: the search without the price. */
export interface PriceAsk { price: number; way: boolean; rest: string }
/** undefined = no price, only a year ("president 2028"), or nothing else named. */
export function priceAsked(q: string): PriceAsk | undefined {
  const way = /\b(?:over|under|above|below)\b/i.test(q), m = [...q.matchAll(TYPED)].at(-1);   // the last: "s&p 500 6850"
  if (!m || (!way && /^\s*(?:19|20)\d\d$/.test(m[0]))) return undefined;
  const rest = `${q.slice(0, m.index)} ${q.slice(m.index + m[0].length)}`.replace(/\b(?:over|under|above|below|at|hits?|reach(?:es)?)\b/gi, " ").trim();
  return /[a-z]\S*[a-z]/i.test(rest) ? { price: m[3] ? Number(m[3]) * 1000 : Number(m[1]!.replace(/,/g, "") + (m[2] ?? "")), way, rest } : undefined;
}

const DOWN = /\b(?:dips?|falls?|drops?|below|under|less than)\b/i;
/** The bets whose own price is nearest the one typed, for when none has it: "bitcoin 100k" found nothing in Check a bet with Bitcoin at $57,000 (Jan 2).
 *  With "above" or "below" a range ("between $50,000 and $52,000") is not what was asked for; nor, with `over` ("above"), is a dip. Nearest first, then the soonest. */
export function nearestPrices<T>(rows: readonly T[], { price, way }: PriceAsk, of: (row: T) => { question: string; closes_at: number }, over = false): T[] {
  return rows.flatMap((row) => {
    const { question, closes_at } = of(row), m = /\$(\d[\d,]*(?:\.\d+)?)(k\b)?/i.exec(question);
    return !m || (way && /\bbetween\b/i.test(question)) || (over && DOWN.test(question)) ? [] : [{ row, closes_at, off: Math.abs(Number(m[1]!.replace(/,/g, "")) * (m[2] ? 1000 : 1) - price) }];
  }).sort((a, b) => a.off - b.off || a.closes_at - b.closes_at).map((x) => x.row);
}

/** How far this bet's number is from the one asked for. `label`: the bet's Yes. undefined = it has none, or it is over a tenth away. */
export function priceOff(label: string, { price }: Pick<PriceAsk, "price">): number | undefined {
  const line = PRICE.exec(label), off = line ? Math.abs(Number(line[1]!.replace(/,/g, "")) - price) : Infinity;
  return off <= price / 10 ? off : undefined;
}
