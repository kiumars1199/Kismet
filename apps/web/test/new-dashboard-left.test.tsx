// @vitest-environment jsdom
// Dec 28: "New dashboard" on a weak signal, then another page: the save's late answer pulled you to the dashboard.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const push = vi.fn();
let saved = (_: unknown) => {};
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/dashboards", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/entitlements", async (real) => ({ ...(await real<object>()), useEntitlements: () => ({ can: () => true, known: true, tier: "premium" }) }));
vi.mock("@/lib/repo/hooks", async (real) => ({ ...(await real<object>()), useCollection: () => [], useStoreState: () => "ready" }));
vi.mock("@/lib/repo", async (real) => ({ ...(await real<object>()), getRepo: () => ({ dashboards: { list: async () => [], insert: () => new Promise((r) => { saved = r; }) } }) }));
const { DashboardList } = await import("@/components/dashboards/Dashboards");

afterEach(() => { cleanup(); push.mockClear(); });

it.each([["/dashboards", 1], ["/bets", 0]])("the answer comes while on %s: moved %i times", async (at, moves) => {
  window.history.replaceState(null, "", "/dashboards");
  render(<DashboardList />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Create my first/ })); });
  window.history.replaceState(null, "", at);
  await act(async () => saved({ id: "d1" }));
  expect(push).toHaveBeenCalledTimes(moves);
});
