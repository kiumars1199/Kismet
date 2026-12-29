// @vitest-environment jsdom
// Dec 29: "A bet closes soon" said it follows every bet "you saved or have alerts on", and only ever followed My list; the $10,000 alert never said that it
// can't watch Kalshi bets. The words are checked against what lib/alerts.ts really looks at.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AlertRule } from "@/lib/repo/types";

const none: never[] = [];
vi.mock("@/lib/repo/hooks", () => ({ useStoreState: () => "ready", useCollection: () => none, useProfile: () => ({ numbers_mode: "simple", odds_format: "percent" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/alerts" }));
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
const { AlertsView, describe: says } = await import("@/components/alerts/AlertsView");

afterEach(cleanup);
const rule = (kind: AlertRule["kind"], market_id: string | null = null) => ({ kind, market_id, threshold: 6, query: null }) as AlertRule;

it("closes soon: the form names My list, as the alert's own line does", async () => {
  render(<AlertsView />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "New alert" })); });
  await act(async () => { fireEvent.click(screen.getByText("A bet closes soon")); });
  expect(screen.getByText("Which bet (leave empty for every bet in My list)")).toBeTruthy();
  expect(says(rule("closing_soon"))).toContain("any bet in My list");
  await act(async () => { fireEvent.click(screen.getByText("A bet is decided")); });
  expect(screen.getByText("Which bet (leave empty for every bet you placed, saved or have alerts on)")).toBeTruthy();
});

it("the $10,000 alert says it is about Polymarket bets", () => {
  expect(says(rule("big_trade"))).toContain("on a Polymarket bet you saved or have an alert on");
  expect(says(rule("big_trade", "m1"))).toContain("on this bet");
});
