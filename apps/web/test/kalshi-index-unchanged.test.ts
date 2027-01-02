// Marc, Dec 10 (20-30 s a filter): the Kalshi index (every open Kalshi market, the biggest file the web reads) is over the memo limit,
// so each instance downloaded and parsed it again every 120 s even when the crawl had not changed. With version.json listing its
// hash, an unchanged index is neither downloaded nor parsed; a new crawl still is.
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

const bucket = new Map<string, Buffer>();
const gets = new Map<string, number>();
const hashOf = (b: Uint8Array) => createHash("sha256").update(b).digest("hex").slice(0, 16);
// one long title puts the file over the 16 M-character memo limit, like the real index (every open Kalshi market)
const PAD = "x".repeat(16_100_000);
const row = (i: number) => [`KX-${i}`, i === 0 ? PAD : `Game ${i}`, "", "sports.nba", "KXNBA", 40, 42, 41, 100, 2_000_000_000, null];
function publish(fetchedAt: number) {
  const files: Record<string, string> = {};
  const body = Buffer.from(JSON.stringify({ meta: { fetched_at: fetchedAt }, rows: Array.from({ length: 50 }, (_, i) => row(i)) }));
  bucket.set("kalshi_index.json", gzipSync(body));
  files["kalshi_index.json"] = hashOf(body);
  bucket.set("version.json", gzipSync(Buffer.from(JSON.stringify({ scanned_at: fetchedAt, files }))));
}

beforeAll(() => {
  Object.assign(process.env, { DATA_SOURCE: "supabase", NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc" });
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(1_800_000_000_000);
  vi.stubGlobal("fetch", async (url: string) => {
    const name = String(url).split("/").pop()!;
    gets.set(name, (gets.get(name) ?? 0) + 1);
    const body = bucket.get(name);
    return body ? new Response(new Uint8Array(body)) : new Response("missing", { status: 400 });
  });
});
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test("an unchanged Kalshi index is not downloaded again; a new crawl is", async () => {
  const store = await import("@/lib/data/store");
  store.forgetVersion(true);
  publish(1000);
  const first = await store.getKalshiIndex();
  expect(first?.rows.length).toBe(50);
  expect(gets.get("kalshi_index.json")).toBe(1);
  // ten refreshes over 20 minutes, same crawl: the same object, no new download
  for (let k = 1; k <= 10; k++) {
    vi.setSystemTime(1_800_000_000_000 + k * 121_000);
    await store.getKalshiIndex();
    const g = await store.getKalshiIndex();   // the background refresh has finished by now
    await new Promise((r) => setTimeout(r, 0));
    expect(g).toBe(first);
  }
  expect(gets.get("kalshi_index.json")).toBe(1);
  // a new crawl: downloaded once, and a new index
  publish(2000);
  store.forgetVersion();
  vi.setSystemTime(1_800_000_000_000 + 11 * 121_000);
  await store.getKalshiIndex();   // answers with the index in hand and refreshes in the background
  // The background refresh unzips and parses 16 MB: seconds on a busy CI runner, so wait for it rather than a fixed few ms.
  // The clock moves on while waiting, as in production: a refresh still in flight from the last loop step read the old
  // version.json, so it keeps the old index and stamps it fresh for TTL_MS; only the next refresh sees the new crawl.
  const next = await vi.waitFor(async () => {
    vi.setSystemTime(Date.now() + 121_000);
    const ix = await store.getKalshiIndex();
    expect(ix?.fetchedAt).toBe(2000);
    return ix;
  }, { timeout: 20_000, interval: 20 });
  expect(gets.get("kalshi_index.json")).toBe(2);
  expect(next?.fetchedAt).toBe(2000);
}, 60_000);
