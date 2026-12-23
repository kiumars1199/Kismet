// Dec 23: the home page took 16.6 s right after a deploy: a stuck Storage connection waited out its whole 15 s try before a new one was made.
// A read with no answer after HEDGE_MS is asked again alongside; the first to answer wins. Real timers: AbortSignal.timeout can't be faked.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Reply = (signal: AbortSignal) => Promise<Response>;
const aborted: number[] = [];
let asks = 0;
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { clearTimeout(t); reject(signal.reason as Error); });
});
const stuck: Reply = async (signal) => { await wait(60_000, signal); return new Response("late"); };
const after = (ms: number, text: string, status = 200): Reply => async (signal) => { await wait(ms, signal); return new Response(text, { status }); };

async function read(file: string, replies: Reply[]) {
  vi.stubGlobal("fetch", (url: string, init: { signal: AbortSignal }) => {
    if (String(url).endsWith("version.json")) return Promise.resolve(new Response("none", { status: 400 }));
    const n = asks++;
    init.signal.addEventListener("abort", () => aborted.push(n));
    return replies[n]!(init.signal);
  });
  const { readSource } = await import("@/lib/data/store");
  const t = performance.now();
  const text = await readSource(file, ["supabase"]).catch((e) => (e as Error).message);
  return { text, ms: performance.now() - t, asks };
}

beforeEach(() => {
  asks = 0; aborted.length = 0;
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("a stuck connection costs about 2 s, not 15, and is dropped", async () => {
  const r = await read("counts-a.json", [stuck, after(20, "fresh")]);
  expect(r).toMatchObject({ text: "fresh", asks: 2 });
  expect(r.ms).toBeLessThan(4_000);
  expect(aborted).toContain(0);
});

it("a normal read is one request", async () => {
  expect(await read("counts-b.json", [after(50, "ok")])).toMatchObject({ text: "ok", asks: 1 });
});

it("slow but alive: the first answer still wins", async () => {
  const r = await read("counts-c.json", [after(2_300, "first"), stuck]);
  expect(r).toMatchObject({ text: "first", asks: 2 });
  expect(aborted).toContain(1);
});

it("a quick failure is tried again at once, and a missing file is not", async () => {
  const r = await read("counts-d.json", [after(5, "busy", 503), after(5, "ok")]);
  expect(r).toMatchObject({ text: "ok", asks: 2 });
  expect(r.ms).toBeLessThan(1_000);
  asks = 0;
  expect((await read("counts-e.json", [after(5, "gone", 404)])).asks).toBe(1);
});

it("the big scan file is not downloaded twice once it has started", async () => {
  const slowBody: Reply = async (signal) => new Response(new ReadableStream({
    async start(c) { c.enqueue(new TextEncoder().encode("{")); await wait(2_600, signal); c.enqueue(new TextEncoder().encode("}")); c.close(); },
  }));
  expect(await read("markets.json", [slowBody, after(5, "second")])).toMatchObject({ text: "{}", asks: 1 });
});
