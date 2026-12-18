// T-hon1 zero-picks data: test/fixtures as the engine writes it once it fails closed (T-mdl1, PR #164): a backtest that
// validates nothing, so no market is validated and every flag is tier "edge"; meta.tiers.best is 0; the precomputed
// top files hold no row. Plus a small settled live record that loses money, so Results and the proof lines have
// something real to say. Writes test-results/zero-fixtures; test/fixtures stays untouched.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const out = "test-results/zero-fixtures";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync("test/fixtures", out, { recursive: true });
const read = (f) => JSON.parse(readFileSync(`${out}/${f}`, "utf8"));
const write = (f, x) => writeFileSync(`${out}/${f}`, JSON.stringify(x));

// flags.json: every flag kept (the scan still sees them) but none is a Best bet
const flags = read("flags.json");
const flagged = new Set(flags.flags.map((m) => m.id));
for (const m of flags.flags) { m.tier = "edge"; m.validated = false; }
const tiers = { best: 0, edge: flags.flags.length };
flags.meta.tiers = tiers;
write("flags.json", flags);

// markets.json: nothing validated; the flagged markets carry their tier
const markets = read("markets.json");
for (const m of markets.markets) { m.validated = false; if (flagged.has(m.id)) m.tier = "edge"; }
markets.meta.tiers = tiers;   // engine/scan.py writes the same meta, tiers included, to markets.json and flags.json
// M2b: a sports market in three carries the sharp-sportsbook fair chance on its sides (engine/fair/attach.py: de-vigged, sums to 1), so the
// honest home shows both lines: "Sharp sportsbooks: N%" where matched, "Market price: N%" everywhere else.
let nSports = 0;
for (const m of markets.markets) {
  if (m.category !== "sports" || m.sides.length !== 2 || nSports++ % 3) continue;
  const p0 = Math.min(0.97, Math.max(0.03, Number((m.sides[0].mid + 0.02).toFixed(3))));
  m.sides[0].fair = { prob: p0, source: "sharp", books: 3, at: markets.meta.scanned_at };
  m.sides[1].fair = { prob: Number((1 - p0).toFixed(3)), source: "sharp", books: 3, at: markets.meta.scanned_at };
  // M3: the same bet on Kalshi (engine/match/xattach.py). Every other matched market has Kalshi cheaper by 2 points (it pays more), the rest dearer
  // (Polymarket pays more); Kalshi's standard taker fee is 0.07 * p * (1 - p) per share.
  const kal = nSports % 2 === 0 ? -0.02 : 0.02;
  const kalshiAt = (mm) => Math.floor(Date.now() / 1000) - (Number(mm.id) % 4 === 0 ? 12 * 60 : 0);   // some quotes 12 min old: the line then says so
  for (const sd of m.sides) {
    const ask = Number(Math.min(0.97, Math.max(0.03, sd.ask + kal)).toFixed(2));
    const fee = Number((0.07 * ask * (1 - ask)).toFixed(4));
    sd.xvenue = { venue: "kalshi", ticker: `KXFIX-${m.id}-${sd.side_index}`, ask, fee, mult: Number((1 / (ask + fee)).toFixed(4)), url: "https://kalshi.com/markets/kxfix", at: kalshiAt(m) };
  }
  if (m.best) m.best = { ...m.sides[m.best.side_index] };
}
write("markets.json", markets);
// the drawer and /m/<id> read the flag row of a flagged market (lib/data/respond.ts marketBody), and the engine writes both files from the same scan rows:
// give the flag rows the same Kalshi quotes
const xById = new Map(markets.markets.map((m) => [m.id, m]));
for (const f of flags.flags) {
  const src = xById.get(f.id);
  if (!src) continue;
  for (const sd of f.sides) { const x = src.sides.find((y) => y.side_index === sd.side_index)?.xvenue; if (x) sd.xvenue = x; }
  const bx = src.sides.find((y) => y.side_index === f.best.side_index)?.xvenue;
  if (bx) f.best = { ...f.best, xvenue: bx };
}
write("flags.json", flags);

// backtest.json: validates nothing. Every return, profit and t-stat it holds is negative.
const lose = (x) => {
  if (Array.isArray(x)) return x.forEach(lose);
  if (!x || typeof x !== "object") return;
  for (const [k, v] of Object.entries(x)) {
    if (typeof v === "number" && ["roi_pct", "pnl_cents_per_share", "pnl_cents", "t_stat", "t", "realized_edge"].includes(k)) x[k] = -Math.abs(v) - 1;
    else lose(v);
  }
};
const backtest = read("backtest.json");
lose(backtest);
write("backtest.json", backtest);

// top.json and counts.json: no Best bet; the per-topic top files are gone (the store answers those, with none)
const top = read("top.json");
top.rows = []; top.total = 0; top.meta.tiers = tiers;
write("top.json", top);
rmSync(`${out}/top-sports.json`, { force: true });
rmSync(`${out}/top-weather.json`, { force: true });
const counts = read("counts.json");
counts.meta.tiers = tiers; counts.tiers = tiers;
counts.best_bets = { total: 0, sections: { "worth it": 0, thin: 0 }, by_category: {} };
write("counts.json", counts);

// The live record: 40 settled bets, 10 in each rating band, 3 of 4 won, at about an 80% price: it loses money.
const t0 = flags.meta.scanned_at - 14 * 86400;
const edges = [0.03, 0.07, 0.12, 0.18];
const rows = [];
for (let i = 0; i < 40; i++) {
  const ask = 0.78, fee = 0.012, edge = edges[i % 4], won = i % 4 !== 3;
  const cost = ask + fee;
  rows.push({
    id: `zero-${i}`, side_index: 0, outcome: "Yes", question: `Zero-picks fixture bet ${i}`,
    category: i % 2 ? "weather" : "sports", niche: i % 2 ? "weather" : "soccer",
    ask, fee, win_prob: Number((cost + edge).toFixed(4)), edge, verdict: "worth it",
    flagged_at: t0 + i * 3600, closes_at: t0 + i * 3600 + 86400,
    result: won ? "won" : "lost", pnl: Number((won ? 1 - cost : -cost).toFixed(4)), graded_at: t0 + i * 3600 + 90000,
  });
}
writeFileSync(`${out}/ledger.jsonl`, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
const stats = (rs) => {
  const wins = rs.filter((r) => r.result === "won").length;
  const pnl = rs.reduce((s, r) => s + r.pnl, 0), staked = rs.reduce((s, r) => s + r.ask + r.fee, 0);
  return {
    entries: rs.length, graded: rs.length, wins, losses: rs.length - wins,
    avg_pnl: Number((pnl / rs.length).toFixed(4)), avg_clv: null,
    roi_pct: Number(((100 * pnl) / staked).toFixed(2)), events: rs.length,
    avg_win_prob: Number((rs.reduce((s, r) => s + r.win_prob, 0) / rs.length).toFixed(4)),
  };
};
const by = (c) => stats(rows.filter((r) => r.category === c));
write("ledger_summary.json", {
  ...stats(rows), first: stats(rows),
  by_category: { sports: by("sports"), weather: by("weather") },
  updated_at: flags.meta.scanned_at,
});
console.log(`zero-picks fixtures: ${flags.flags.length} flags, 0 best, ${rows.length} settled live bets -> ${out}`);
