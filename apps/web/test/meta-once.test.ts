import { afterEach, expect, it, vi } from "vitest";
import { fetchMeta } from "@/lib/api-core";

afterEach(() => vi.unstubAllGlobals());
it("two asks at once are one request; a later one is new; a failure isn't kept", async () => {
  let ok = false;
  const f = vi.fn(async () => (ok ? Response.json({ meta: { scanned_at: 1 } }) : Response.json({}, { status: 500 })));
  vi.stubGlobal("fetch", f);
  const [a, b] = await Promise.allSettled([fetchMeta(), fetchMeta()]);
  expect([a.status, b.status]).toEqual(["rejected", "rejected"]);
  const n = f.mock.calls.length;   // a failed read may be asked twice on its own (lib/ask.ts)
  ok = true;
  const [x, y] = await Promise.all([fetchMeta(), fetchMeta()]);
  expect(x).toBe(y);
  expect(f.mock.calls.length).toBe(n + 1);
  await fetchMeta();
  expect(f.mock.calls.length).toBe(n + 2);
});
