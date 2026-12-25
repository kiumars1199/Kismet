// @vitest-environment jsdom
// Dec 25: a page reloaded with a bet open fetched the bet window's code only after another piece had loaded and drawn. Any other page must not fetch it.
import { afterEach, expect, it, vi } from "vitest";

const loaded = vi.fn();
vi.mock("@/components/market/DrawerHost", () => { loaded(); return { DrawerHost: () => null }; });
afterEach(() => { vi.resetModules(); loaded.mockClear(); });

// The page that does fetch it comes last: vitest runs a mock's factory once per file, so nothing after it would count.
for (const [url, times] of [["/", 0], ["/check?m=123", 0], ["/markets?min=3", 0], ["/markets?q=x&m=123", 1]] as const)
  it(`${url}: the bet window's code is ${times ? "" : "not "}fetched at once`, async () => {
    window.history.replaceState(null, "", url);
    await import("@/components/shell/LazyHosts");
    await new Promise((r) => setTimeout(r, 50));
    expect(loaded).toHaveBeenCalledTimes(times);
  });
