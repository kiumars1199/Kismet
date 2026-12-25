// T-hon1: while nothing validates (a backtest without `tradable.of`, the old rule) no backtest return shows anywhere:
// not on /results (week, category, timing tables, the By payout headline), not in the MCP track_record tool, and
// not on a "closest" (nonPick) card.
import type { ReactElement } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ApiRow } from "@/lib/api";
import type { BacktestFile } from "@/lib/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }),
}));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/server")>()),
  authEnabled: () => true,
  getUser: async () => null,
  getMe: async () => ({ user: null, tier: "free", status: null, current_period_end: null, cancel_at_period_end: false, beta: false }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
const bt = vi.hoisted(() => ({ newRule: false }));
vi.mock("@/lib/data/top", async (orig) => {
  const o = await orig<typeof import("@/lib/data/top")>();
  return {
    ...o,
    getResults: async () => {
      const r = await o.getResults();
      const backtest = { ...r.backtest } as BacktestFile;
      if (bt.newRule) backtest.tradable = { rows: 10, of: 10 };
      else delete backtest.tradable;
      return { ...r, backtest };
    },
  };
});

const { default: Page } = await import("@/app/results/all/page");
const { BetCard } = await import("@/components/market/BetCard");
const { getStore } = await import("@/lib/data/store");
const { trackRecord } = await import("@/lib/mcp/server");
const { getResults } = await import("@/lib/data/top");
const { chosenResult } = await import("@/lib/data/model");
const { edge, formatCount, ret } = await import("@/lib/format");

const html = async () => renderToStaticMarkup((await Page()) as ReactElement);

describe("/results under the old-rule backtest", () => {
  it("hides the week, category and timing tables and the By payout headline", async () => {
    bt.newRule = false;
    const out = await html();
    for (const id of ["weeks-h", "cats-h", "close-h"]) expect(out, id).not.toContain(`id="${id}"`);
    expect(out).not.toContain("Show weeks as a table");
    // the tiles (Average return, Per $1 share), the edge chart's "Actually earned" and the payout table's ROI
    expect(out).not.toContain("Average return");
    expect(out).not.toContain("Per $1 share");
    for (const id of ["edges-h", "pays-h"]) expect(out, id).not.toContain(`id="${id}"`);
    expect(out).not.toContain("Actually earned");
    const pays = out.slice(out.indexOf('id="pays-h"'));
    expect(pays.slice(0, pays.indexOf("</section>"))).not.toContain('data-testid="headline"');
  });
  it("shows them again once a new-rule run (tradable.of) exists", async () => {
    bt.newRule = true;
    const out = await html();
    for (const id of ["weeks-h", "cats-h", "close-h", "edges-h", "pays-h"]) expect(out, id).toContain(`id="${id}"`);
    expect(out).toContain("Per $1 share");
    // S6's equality, for a run marked `tradable.of`: the tiles show the file's own numbers
    const tile = (k: string) => out.match(new RegExp(`data-testid="tile-${k}".*?data-testid="tile-value"[^>]*>([^<]*)<`, "s"))?.[1];
    const r = chosenResult((await getResults()).backtest)!.taker!;
    expect(tile("bets")).toBe(formatCount(r.flags));
    expect(tile("ret")).toBe(ret(r.roi_pct));
    expect(tile("cents")).toBe(edge(r.pnl_cents_per_share! / 100));
    expect(tile("t")).toBe(r.t_stat!.toFixed(1));
    expect(tile("events")).toBe(formatCount(r.events));
    bt.newRule = false;
  });
  it("what each number means and rests on needs no mouse: an i on every tile, events and win rate in the payout table (Dec 25)", async () => {
    bt.newRule = true;
    const out = await html();
    bt.newRule = false;
    for (const k of ["bets", "ret", "cents", "t", "events"]) {
      const at = out.slice(out.indexOf(`data-testid="tile-${k}"`));
      expect(at.slice(0, at.indexOf('data-testid="tile-value"')), k).toMatch(/<button[^>]*popoverTarget="[^"]+"[^>]*aria-label="What “[^”]+” means"/i);
    }
    const pays = out.slice(out.indexOf('id="pays-h"'));
    expect(pays.slice(0, pays.indexOf("</section>"))).toMatch(/>[\d,.kK]+ events<\/span><span[^>]*>won \d+%</);
  });
});

describe("MCP track_record under the old-rule backtest", () => {
  const run = async (newRule: boolean) => {
    const store = await getStore();
    const before = store.backtest.tradable;
    if (newRule) store.backtest.tradable = { rows: 10, of: 10 }; else delete store.backtest.tradable;
    try {
      const r = await trackRecord({}, { user: null } as never, store);
      return r.content.map((c) => ("text" in c ? c.text : "")).join("\n");
    } finally {
      if (before) store.backtest.tradable = before; else delete store.backtest.tradable;
    }
  };
  it("prints no tiles, by-payout or by-category returns", async () => {
    const t = await run(false);
    expect(t).toMatch(/old rule/);
    expect(t).not.toMatch(/every bet, no filter|By payout|By category|Best bets tested/);
  });
  it("prints them under a new-rule run", async () => {
    const t = await run(true);
    expect(t).toMatch(/every bet, no filter/);
    expect(t).toMatch(/By payout/);
  });
});

describe("a closest (nonPick) card", () => {
  it("shows no estimated return on its face or inside Why this bet?", async () => {
    const store = await getStore();
    const m = store.flags.find((x) => x.us && x.best.roi_pct > 0) ?? store.flags[0]!;
    const r = { market: m, side: m.best } as ApiRow;
    const pick = renderToStaticMarkup(createElement(BetCard, { r }));
    expect(pick).toContain('data-testid="card-return"');
    expect(pick).toContain('data-testid="why-return"');
    const non = renderToStaticMarkup(createElement(BetCard, { r, nonPick: true }));
    expect(non).not.toContain("est. return");
    expect(non).not.toContain('data-testid="card-return"');
    expect(non).not.toContain('data-testid="why-return"');
    expect(non).not.toContain("Estimated return");
  });
});
