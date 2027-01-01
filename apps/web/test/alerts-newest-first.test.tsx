// @vitest-environment jsdom
// Dec 30: the account sends the newest alert first, and one made since was added after all of them: with a long list it seemed not to be there.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AlertRule } from "@/lib/repo/types";

const rule = (name: string, created_at: string) => ({ id: name, name, created_at, kind: "market_price", market_id: "kalshi:A", side_index: 0, threshold: 0.5, enabled: true, channels: ["inapp"], cooldown_minutes: 60, query: null, last_fired_at: null }) as unknown as AlertRule;
const held = [rule("second", "2026-12-02T00:00:00Z"), rule("first", "2026-12-01T00:00:00Z"), rule("just made", "2026-12-30T00:00:00Z")], none: never[] = [];
vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: (n: string) => (n === "alert_rules" ? held : none), useProfile: () => ({ numbers_mode: "simple", odds_format: "percent" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/alerts" }));
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
const { AlertsView } = await import("@/components/alerts/AlertsView");
afterEach(cleanup);

it("your alerts are listed newest first, the one just made too", () => {
  render(<AlertsView />);
  expect(screen.getAllByRole("switch", { name: / enabled$/ }).map((s) => s.getAttribute("aria-label") ?? s.textContent)).toEqual(["just made enabled", "second enabled", "first enabled"]);
  expect(held.map((r) => r.name)).toEqual(["second", "first", "just made"]);   // the account's own rows are not moved
});
