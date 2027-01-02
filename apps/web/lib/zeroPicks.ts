// T-hon1: the zero-picks state. Once the engine fails closed (T-mdl1: a backtest that validates nothing means no Best
// bets), a scan can have no tier-best row at all. Every surface then says so plainly, in the same words, and never
// calls what it shows instead (closest games, All markets) a pick or good value.

/** True when the scan flagged no Best bet at all: meta.tiers is there and its `best` is 0 or missing (engine/scan.py and
 *  precompute.py write it explicitly). Unknown (older scans with no tiers at all) is false. */
export const noPicks = (meta: { tiers?: { best?: number } } | null | undefined): boolean =>
  !!meta?.tiers && !meta.tiers.best;

/** M2b: what the product says while nothing validates. One honest line, the same everywhere (home, Combos, /about, /pricing):
 *  "No bet beats its price right now. These are the most likely winners at each payout."
 *  Nothing on screen then calls a bet a pick, a best bet, good value, an edge or worth it. */
export const NO_PICKS_TITLE = "No bet beats its price right now";
export const NO_PICKS_LINE = "These are the most likely winners at each payout.";
export const HONEST_LINE = `${NO_PICKS_TITLE}. ${NO_PICKS_LINE}`;
/** Today's line for the order the list is in. Dec 28: with "Biggest payout" picked, long shots stood under "the most likely winners". */
export const honestLine = (sort: { key: string; dir: string }): string =>
  sort.key === "win_prob" && sort.dir === "desc" ? HONEST_LINE
  : `${NO_PICKS_TITLE}.${sort.key === "pays" && sort.dir === "desc" ? " Biggest payouts first." : sort.key === "closes" && sort.dir === "asc" ? " Closing soonest first." : ""}`;

/** The name of the home tab, its page title and the bottom-tab label (it was "Best bets"): honest on any day. */
export const LIST_NAME = "Most likely";

/** The home's h1 and page title since Dec 8 (the tab's own label is LIST_NAME until the three-tab nav lands). */
export const TODAY_NAME = "Today";
