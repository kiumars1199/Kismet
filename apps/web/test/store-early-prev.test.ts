// Dec 26: on a fresh server, Free's older scan was downloaded only after the newest one had arrived and been built. Now both are asked for together,
// only when version.json says the newest is still inside Free's delay. Later that day: the older one answers without waiting for the newest at all.
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const file = (f: string) => readFileSync(`test/fixtures/${f}`, "utf8");
const was = (JSON.parse(file("flags.json")) as { meta: { scanned_at: number } }).meta.scanned_at;
const at = (f: string, t: number) => file(f).replace(String(was), String(t));
const NOW = was + 100_000;
let bucket: Map<string, string>;
let asked: string[];
let open: (() => void) | undefined;   // lets markets.json through

const publish = (newest: number, prev: number) => {
  bucket = new Map(["model.json", "backtest.json"].map((f) => [f, file(f)]));
  for (const f of ["markets", "flags"]) { bucket.set(`${f}.json`, at(`${f}.json`, newest)); bucket.set(`${f}-prev.json`, at(`${f}.json`, prev)); }
  bucket.set("version.json", JSON.stringify({ scanned_at: newest, files: {} }));
};
beforeEach(() => {
  Object.assign(process.env, { DATA_SOURCE: "supabase", NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc" });
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW * 1000);
  asked = [];
  const gate = new Promise<void>((r) => { open = r; });
  vi.stubGlobal("fetch", async (url: string) => {
    const name = String(url).split("/").pop()!;
    asked.push(name);
    if (name === "markets.json") await gate;
    const body = bucket.get(name);
    return body ? new Response(new Uint8Array(gzipSync(Buffer.from(body)))) : new Response("missing", { status: 400 });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const count = (name: string) => asked.filter((x) => x === name).length;

it("the newest scan is too young for Free: the older one answers before the newest has arrived, and is asked for once", async () => {
  publish(NOW - 5 * 60, NOW - 20 * 60);
  const store = await import("@/lib/data/store");
  store._resetStore();
  const first = await Promise.all([store.getStoreFor("free"), store.getStoreFor("free")]);   // markets.json is still on its way
  for (const s of first) expect(s.meta.scanned_at).toBe(NOW - 20 * 60);
  const paid = store.getStoreFor("pro");
  open!();
  expect((await paid).meta.scanned_at).toBe(NOW - 5 * 60);   // a paid plan waits for the newest, as before
  expect(await store.getStoreFor("free")).toBe(first[0]);     // the same copy, not another one built
  expect(count("markets-prev.json")).toBe(1);
  expect(count("markets.json")).toBe(1);
  vi.setSystemTime((NOW + 11 * 60) * 1000);
  expect((await store.getStoreFor("free")).meta.scanned_at).toBe(NOW - 5 * 60);   // old enough now
});

it("the older copy doesn't answer alone for more than a minute, nor when it is too young or too old itself", async () => {
  publish(NOW - 5 * 60, NOW - 20 * 60);
  const store = await import("@/lib/data/store");
  store._resetStore();
  await store.getStoreFor("free");
  vi.setSystemTime((NOW + 61) * 1000);
  const waits = store.getStoreFor("free");
  let answered = false;
  void waits.then(() => { answered = true; });
  await new Promise((r) => setTimeout(r, 50));
  expect(answered).toBe(false);
  open!();
  expect((await waits).meta.scanned_at).toBe(NOW - 20 * 60);
  for (const prev of [NOW - 10 * 60, NOW - 3 * 3600]) {
    publish(NOW - 5 * 60, prev);
    vi.setSystemTime(NOW * 1000);
    store._resetStore();
    await expect(store.getStoreFor("free")).rejects.toThrow();   // never that copy
  }
});

it("the newest scan is old enough: nothing extra is downloaded; nor for a paid plan", async () => {
  publish(NOW - 16 * 60, NOW - 40 * 60);
  const store = await import("@/lib/data/store");
  store._resetStore();
  open!();
  expect((await store.getStoreFor("free")).meta.scanned_at).toBe(NOW - 16 * 60);
  publish(NOW - 5 * 60, NOW - 20 * 60);
  store._resetStore();
  expect((await store.getStoreFor("pro")).meta.scanned_at).toBe(NOW - 5 * 60);
  expect(count("markets-prev.json")).toBe(0);
});

it("an older copy caught in the middle of an upload is read again, not shown", async () => {
  publish(NOW - 5 * 60, NOW - 20 * 60);
  const good = bucket.get("flags-prev.json")!;
  bucket.set("flags-prev.json", at("flags.json", NOW - 50 * 60));   // another scan's flags
  const store = await import("@/lib/data/store");
  store._resetStore();
  const free = store.getStoreFor("free");
  await vi.waitFor(() => expect(asked).toContain("flags-prev.json"));
  await new Promise((r) => setTimeout(r, 50));
  bucket.set("flags-prev.json", good);
  open!();
  expect((await free).meta.scanned_at).toBe(NOW - 20 * 60);
  expect(count("flags-prev.json")).toBe(2);
});
