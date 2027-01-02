// T-hon1: the live record by rating band, the honest answer to "do higher-rated bets do better?".
// ledger_summary.json has no band split, so this reads ledger.jsonl (one row per logged best bet, graded when its
// market settles; engine/ledger.py) and counts each bet once: the first flag per market and side, like the summary's
// `first`. The band is the rating we showed at that first flag: `edge`, our chance minus the ask and fee, in points.
// Pure except loadLiveBands, which reads the file through the store's source chain and caches it for 120 s.

/** The ledger fields this needs (engine/ledger.py). Kept local: lib/types.ts is shared with other lanes. */
export interface LedgerRow {
  id: string; side_index: number; flagged_at: number;
  edge?: number | null; win_prob?: number | null; ask?: number | null;
  result?: "won" | "lost" | null; pnl?: number | null;
}

export interface BandStats {
  key: string; label: string;
  bets: number;        // settled, each bet once
  predicted: number;   // average win chance we showed (0-1)
  won: number;         // share that won (0-1)
  perBet: number;      // average profit per $1 share at the ask plus the fee (0.01 = 1 point)
}
export interface LiveBands { all: BandStats | null; bands: BandStats[] }

const BANDS: { key: string; label: string; lo: number; hi: number }[] = [
  { key: "2-5", label: "2–5 pts", lo: 0.02, hi: 0.05 },
  { key: "5-10", label: "5–10 pts", lo: 0.05, hi: 0.1 },
  { key: "10-15", label: "10–15 pts", lo: 0.1, hi: 0.15 },
  { key: "15+", label: "15+ pts", lo: 0.15, hi: Infinity },
];
const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Parse ledger.jsonl; a torn or broken line is skipped. */
export function parseLedger(text: string | undefined): LedgerRow[] {
  const out: LedgerRow[] = [];
  for (const line of text?.split("\n") ?? []) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as LedgerRow;
      if (r && typeof r.id === "string" && num(r.side_index) && num(r.flagged_at)) out.push(r);
    } catch { /* the grader may be mid-write */ }
  }
  return out;
}

function stats(key: string, label: string, rows: LedgerRow[]): BandStats {
  const n = rows.length;
  const sum = (f: (r: LedgerRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  return {
    key, label, bets: n,
    predicted: n ? sum((r) => r.win_prob as number) / n : 0,
    won: n ? sum((r) => (r.result === "won" ? 1 : 0)) / n : 0,
    perBet: n ? sum((r) => r.pnl as number) / n : 0,
  };
}

/** Settled bets, each counted once (first flag per market and side), split by the rating shown at that flag. */
export function liveBands(rows: LedgerRow[]): LiveBands {
  const first = new Map<string, LedgerRow>();
  for (const r of rows) {
    const k = `${r.id}:${r.side_index}`;
    const had = first.get(k);
    if (!had || r.flagged_at < had.flagged_at) first.set(k, r);
  }
  const settled = [...first.values()].filter((r) => (r.result === "won" || r.result === "lost") && num(r.pnl) && num(r.win_prob));
  if (!settled.length) return { all: null, bands: [] };
  const inBand = (r: LedgerRow, b: (typeof BANDS)[number]) => num(r.edge) && r.edge >= b.lo && r.edge < b.hi;
  // Gate 2: a pick whose rating fits no band (none logged, or under 2 pts) still counts, in "Other", so the bands add up to `all`
  const rest = settled.filter((r) => !BANDS.some((b) => inBand(r, b)));
  const bands = [...BANDS.map((b) => stats(b.key, b.label, settled.filter((r) => inBand(r, b)))), stats("other", "Other ratings", rest)]
    .filter((b) => b.bets > 0);
  return { all: stats("all", "All", settled), bands };
}

const TTL_MS = 120_000;
let memo: { at: number; p: Promise<LiveBands | null> } | null = null;
/** Server only: the bands from the current source's ledger.jsonl, or null when there is none. */
export function loadLiveBands(now = Date.now()): Promise<LiveBands | null> {
  if (memo && now - memo.at < TTL_MS) return memo.p;
  const p = import("@/lib/data/store")
    .then(({ readSource }) => readSource("ledger.jsonl"))
    .then((text) => (text ? liveBands(parseLedger(text)) : null))
    .catch(() => null);
  memo = { at: now, p };
  return p;
}
export const _resetLiveBands = () => { memo = null; };
