// /markets table: a pinned width per column (the table is `table-layout: fixed`, so rows mounting while you scroll can't re-size
// columns). Whole class strings, so Tailwind sees them; widthAt() reads the same strings, so the numbers tested are the numbers rendered.
// A fixed table is exactly as wide as its columns whatever the font. Market is the flexible column: it takes what the others leave (so a
// Pro column added at 1280 narrows Market instead of making the box scroll), never below MARKET_MIN, and the table's min-width is the sum
// with that minimum. The widths are in rem, so with larger text the columns grow along (in px, "Estimated return" ran over "Won before", Dec 30); widthAt() and
// the sums give px at the normal 16 px text. test/market-table-cols.test.ts pins the numbers.
export const MARKET_MIN = 140;
/** Below 1280 px (tablets) the table scrolls in its box anyway, so the bet's name gets room: at 140 px "Denmark vs Norway: both teams to score" stopped at "both…" (Dec 30). */
const MARKET_TABLET = 240;
export const COL_CLASS: Record<string, string> = {
  star: "w-[3.75rem]",
  market: "",   // no width: the one flexible column. In a fixed table it gets exactly what the others leave, whatever the content, so it is stable too
  bet: "w-[8.5rem] min-[1366px]:w-[10.625rem] min-[1440px]:w-[15rem]",   // from 1440 the Bet cell never wraps
  return: "w-[7.875rem]", won: "w-[6.0625rem]", says: "w-[6.25rem]", chance: "w-[7.5rem]", closes: "w-[4.375rem]",
  topic: "w-[6.25rem] min-[1280px]:w-[3.75rem] min-[1366px]:w-[4.375rem] min-[1440px]:w-[7rem]",
  alert: "w-[9.875rem]",
  mid: "w-[5.5rem]", spread: "w-[6rem]", fee: "w-[5rem]", volume: "w-[6rem]", volume_24h: "w-[6.875rem]", liquidity: "w-[6.25rem]",
  evidence: "w-[6.5rem]", level: "w-[7.5rem]", type: "w-[7.5rem]", retention: "w-[6.5rem]", capacity: "w-[6.5rem]",
  verdict: "w-[7.5rem]", realistic: "w-[8.125rem]",
};

export const DEFAULT_COLUMNS = ["star", "market", "bet", "return", "won", "says", "chance", "closes", "topic", "alert"];

/** Width in px, at 16 px text, of a column at a viewport width (0 = the base width). */
export function widthAt(id: string, viewport: number): number {
  const cls = COL_CLASS[id] ?? "w-[6.25rem]";
  const base = /(?:^| )w-\[([\d.]+)rem\]/.exec(cls);
  if (!base) return id !== "market" ? 100 : viewport < 1280 ? MARKET_TABLET : MARKET_MIN;
  let rem = Number(base[1]);
  for (const m of cls.matchAll(/min-\[(\d+)px\]:w-\[([\d.]+)rem\]/g)) if (viewport >= Number(m[1])) rem = Number(m[2]);
  return rem * 16;
}

/** The box the table sits in at a viewport width: the page's side padding and scrollbar take 66 px (measured: 1280 -> 1214). */
export const boxAt = (viewport: number) => viewport - 66;
export const defaultSum = (viewport: number) => DEFAULT_COLUMNS.reduce((a, id) => a + widthAt(id, viewport), 0);

/** What Market gets at a viewport width with these other columns visible: the box minus the others (never below MARKET_MIN). */
export const marketAt = (viewport: number, ids: string[] = DEFAULT_COLUMNS) =>
  Math.max(MARKET_MIN, boxAt(viewport) - ids.filter((id) => id !== "market").reduce((a, id) => a + widthAt(id, viewport), 0));

/** The viewport widths at which some column changes width (0 = the base widths). */
export const BREAKPOINTS = [0, 1280, 1366, 1440] as const;

/** The table's min-width for these visible columns at a breakpoint: every pinned column at its width there, plus Market's floor. */
export const minWidthAt = (ids: string[], viewport: number) => ids.reduce((a, id) => a + widthAt(id, viewport), 0);
