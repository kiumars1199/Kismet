// Jan 1: the menu's All bets opens on Kalshi. With Kalshi allowed but its files not loaded, that address answered an empty list.
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { MarketsResponse } from "@/lib/api";

afterEach(() => vi.unstubAllEnvs());

const ask = async (dir: string) => {
  vi.resetModules();
  vi.stubEnv("DATA_DIR", dir);
  vi.stubEnv("DATA_CLOCK", "scan");
  vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
  vi.stubEnv("KALSHI_LIVE", "0");
  const { GET } = await import("@/app/api/markets/route");
  return (await (await GET(new Request("http://test/api/markets?ven=kalshi"))).json()) as MarketsResponse;
};

it("lists Kalshi's bets when they are there, and the normal list when they aren't", async () => {
  const on = await ask("test/fixtures");
  expect(on.kalshi!.total).toBeGreaterThan(0);
  expect(on.rows).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), "no-kalshi-"));
  cpSync("test/fixtures", dir, { recursive: true, filter: (f) => !/kalshi(_index)?\.json$/.test(f) });
  const off = await ask(dir);
  expect(off.total).toBeGreaterThan(0);
  expect(off.rows.length).toBeGreaterThan(0);
});
