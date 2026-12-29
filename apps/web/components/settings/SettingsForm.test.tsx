// @vitest-environment jsdom
// Dec 27: "Odds format: how a price is written" offered Percent, Multiplier and American, and changed nothing on any page: only an alert's payout reads it.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_PROFILE } from "@/lib/repo/types";

const patch = vi.fn(async () => ({}));
let profile = { ...DEFAULT_PROFILE };
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/settings" }));
vi.mock("@/lib/api", () => ({ fetchMeta: () => new Promise(() => {}) }));
vi.mock("@/lib/repo", async (orig) => ({ ...(await orig<object>()), isRepoReady: () => true, repoReady: Promise.resolve(), getRepo: () => ({ profileSnapshot: () => profile, profile: { patch } }) }));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => profile, useCollection: () => [], useStoreState: () => "ready" }));
const who = vi.hoisted(() => ({ me: null as unknown }));
vi.mock("@/lib/me", async (orig) => ({ ...(await orig<object>()), useMe: () => who.me }));
vi.stubGlobal("fetch", () => new Promise(() => {}));

const { SettingsForm } = await import("./SettingsForm");
afterEach(cleanup);

it("says the choice is for alerts, and what an older account picked shows as what its alerts already say", () => {
  profile = { ...DEFAULT_PROFILE, odds_format: "percent" };
  render(<SettingsForm />);
  expect(screen.queryByText("Odds format")).toBeNull();
  const group = screen.getByRole("radiogroup", { name: "Payout in alerts" });
  expect([...group.querySelectorAll('[role="radio"]')].map((o) => [o.textContent, o.getAttribute("aria-checked")])).toEqual([["1.47x", "true"], ["American · −213", "false"]]);
  expect(screen.getByText(/^Simple shows .* On Polymarket bets and the calculators, Pro/)).toBeTruthy();   // Kalshi bets show no gap in either
  fireEvent.click(screen.getByRole("radio", { name: "American · −213" }));
  expect(patch).toHaveBeenCalledWith({ odds_format: "american" });
});

it("signed in, the download is the account's own file from the server, not what this page has loaded; signed out, this browser's", () => {
  who.me = { user: { id: "u1" } };
  render(<SettingsForm />);
  expect(screen.getByRole("link", { name: "Download (JSON file)" }).getAttribute("href")).toBe("/api/account/export");
  expect(screen.queryByRole("button", { name: "Export my data" })).toBeNull();
  cleanup();
  who.me = null;
  render(<SettingsForm />);
  expect(screen.getByRole("button", { name: "Export my data" })).toBeTruthy();
});
