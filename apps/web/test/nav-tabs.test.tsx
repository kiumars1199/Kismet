// @vitest-environment jsdom
// Dec 8: signed in the bar is exactly Today / Parlay / My bets; signed out How it works / Pricing / Sign up; every page that lost
// its tab is in the Menu (and the footer).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/me", () => ({ useMe: () => null, headerView: () => null }));
afterEach(cleanup);

const { TABS, SALES_TABS, MENU_LINKS, MORE_LINKS } = await import("@/components/shell/nav");
const { AccountMenu } = await import("@/components/shell/AccountMenu");
const { MobileNav } = await import("@/components/shell/MobileNav");

describe("navigation", () => {
  it("signed in: exactly Today, Parlay, My bets", () => {
    expect(TABS.map((t) => [t.label, t.href])).toEqual([["Today", "/"], ["Parlay", "/combos"], ["My bets", "/bets"]]);
    render(<MobileNav hint={{ signedIn: true } as never} />);
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual(["Today", "Parlay", "My bets"]);
  });
  it("signed out: How it works, Pricing, then Sign up", () => {
    expect(SALES_TABS.map((t) => t.label)).toEqual(["How it works", "Pricing"]);
    render(<MobileNav signedOutHint />);
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual(["How it works", "Pricing", "Sign up"]);
  });
  it("the menu holds every page that lost its tab; the footer keeps Check and Results", () => {
    const hrefs = MENU_LINKS.map((l) => l.href);
    for (const h of ["/results", "/alerts", "/watchlist", "/markets", "/tools", "/dashboards", "/settings", "/about", "/pricing", "/account"]) expect(hrefs).toContain(h);
    const foot = MORE_LINKS.map((l) => l.href);
    for (const h of ["/check", "/check/combo", "/results"]) expect(foot).toContain(h);
  });
  // Dec 24: signed in, Check a bet was only in the footer, a scroll to the very bottom of Today
  it("the menu has Check a bet, near the top, and it opens /check", () => {
    const i = MENU_LINKS.findIndex((l) => l.href === "/check");
    expect(MENU_LINKS[i]).toEqual({ href: "/check", label: "Check a bet", hint: "Paste a link or search" });
    expect(i).toBeLessThan(3);
    render(<AccountMenu />);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("link", { name: /Check a bet/ }).getAttribute("href")).toBe("/check");
    expect(TABS.map((t) => t.label)).toEqual(["Today", "Parlay", "My bets"]);   // the three tabs are untouched
  });
  // Jan 1: the menu led to "All bets" without one Kalshi bet on it
  it("All bets opens on Kalshi; every other link goes to its page", () => {
    render(<AccountMenu />);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("link", { name: "All bets" }).getAttribute("href")).toBe("/markets?ven=kalshi");
    expect(screen.getByRole("link", { name: /Results/ }).getAttribute("href")).toBe("/results");
  });
  it("the menu button toggles aria-expanded, lists the links and Log out, and Esc closes it and returns focus", () => {
    render(<AccountMenu />);
    const btn = screen.getByRole("button", { name: "Menu" });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(btn);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: /Results/ }).getAttribute("href")).toBe("/results");
    expect(screen.getByRole("button", { name: "Log out" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(btn);
  });
});
