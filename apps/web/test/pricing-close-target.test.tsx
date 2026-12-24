// @vitest-environment jsdom
// The pricing X goes back to where the visitor came from (Dec 24); it used to always go home and drop the bet being checked.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeTarget } from "@/lib/pricing/close-target";
import { PricingClose } from "@/components/pricing/PricingClose";

const O = "https://kismetodds.com";
const e = (key: string, path: string | null) => ({ key, url: path === null ? null : O + path });
afterEach(() => { cleanup(); delete (window as unknown as { navigation?: unknown }).navigation; });

describe("closeTarget", () => {
  it("returns to the page before Pricing, query and all", () => {
    expect(closeTarget([e("a", "/"), e("b", "/check?m=1&side=0"), e("c", "/pricing")], 2)).toEqual(e("b", "/check?m=1&side=0"));
  });
  it("skips Pricing's own entries (its #anchors) and the one-way sign-in steps", () => {
    expect(closeTarget([e("a", "/check"), e("b", "/pricing"), e("c", "/pricing#compare")], 2)?.key).toBe("a");
    expect(closeTarget([e("a", "/m/9"), e("b", "/onboarding"), e("c", "/auth/callback?x=1"), e("d", "/pricing")], 3)?.key).toBe("a");
  });
  it("null when Pricing is the first page of ours in this tab (opened directly, or back from Stripe)", () => {
    expect(closeTarget([e("a", "/pricing")], 0)).toBeNull();
    expect(closeTarget([e("a", "/pricing"), e("b", "/pricing#faq")], 1)).toBeNull();
    expect(closeTarget([], 0)).toBeNull();
  });
  it("null rather than a guess when the browser hides an entry", () => {
    expect(closeTarget([e("a", "/"), e("b", null), e("c", "/pricing")], 2)).toBeNull();
  });
  it("ignores entries after the current one", () => {
    expect(closeTarget([e("a", "/results"), e("b", "/pricing"), e("c", "/signup")], 1)?.key).toBe("a");
  });
});

describe("PricingClose", () => {
  it("is a plain link to the given page; without the Navigation API a tap just follows it", () => {
    render(<PricingClose href="/account" />);
    const a = screen.getByRole("link", { name: "Close" });
    expect(a.getAttribute("href")).toBe("/account");
    expect(fireEvent.click(a)).toBe(true);   // not prevented
  });
  it("with an earlier page of ours, a tap goes back to it instead", () => {
    const traverseTo = vi.fn(() => Promise.resolve());
    (window as unknown as { navigation: unknown }).navigation = { entries: () => [e("a", "/check?m=1&side=0"), e("b", "/pricing")], currentEntry: { index: 1 }, traverseTo };
    render(<PricingClose href="/" />);
    expect(fireEvent.click(screen.getByRole("link", { name: "Close" }))).toBe(false);   // prevented
    expect(traverseTo).toHaveBeenCalledWith("a");
  });
  it("with no earlier page, or a modified click, the link is left alone", () => {
    const traverseTo = vi.fn(() => Promise.resolve());
    (window as unknown as { navigation: unknown }).navigation = { entries: () => [e("a", "/pricing")], currentEntry: { index: 0 }, traverseTo };
    render(<PricingClose href="/" />);
    expect(fireEvent.click(screen.getByRole("link", { name: "Close" }))).toBe(true);
    (window as unknown as { navigation: { entries: () => unknown; currentEntry: { index: number } } }).navigation.entries = () => [e("a", "/"), e("b", "/pricing")];
    (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry = { index: 1 };
    expect(fireEvent.click(screen.getByRole("link", { name: "Close" }), { ctrlKey: true })).toBe(true);
    expect(traverseTo).not.toHaveBeenCalled();
  });
});
