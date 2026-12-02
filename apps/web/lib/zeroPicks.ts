// T-hon1: the zero-picks state. Once the engine fails closed (T-mdl1: a backtest that validates nothing means no Best
// bets), a scan can have no tier-best row at all. Every surface then says so plainly, in the same words, and never
// calls what it shows instead (closest games, All markets) a pick or good value.

/** True when the scan flagged no Best bet at all: meta.tiers is there and its `best` is 0 or missing (engine/scan.py and
 *  precompute.py write it explicitly). Unknown (older scans with no tiers at all) is false. */
export const noPicks = (meta: { tiers?: { best?: number } } | null | undefined): boolean =>
  !!meta?.tiers && !meta.tiers.best;

export const NO_PICKS_TITLE = "No bet passes our checks right now";
export const NO_PICKS_LINE =
  "So there are no best bets today. We'd rather show none than list bets that don't hold up. The next scan may find some.";
