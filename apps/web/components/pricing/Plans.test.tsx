// @vitest-environment jsdom
// T-291 #12, #14, #15: plan buttons are right in the server HTML (no "Coming soon" flash), "Start free" signs up,
// and the yearly "save N%" labels follow the prices in config/site.json.
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { yearlySavingPct, yearlySavings } from "@/lib/billing/plans";
import { can } from "@/lib/entitlements";
import { SITE } from "@/lib/site";
import type { PlanCtx } from "./Plans";

vi.mock("@/lib/telemetry", () => ({ track: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a>, useLinkStatus: () => ({ pending: false }) }));
const { Plans, MONTHS_FREE, TRIAL_NOTE, EARLY_MONTHLY } = await import("./Plans");
const { planBodies } = await import("./plan-copy");

const ctx: PlanCtx = { demo: false, auth: true, billing: true, signedIn: false, tier: "free" };
const html = (c = ctx) => renderToString(<Plans bodies={planBodies(15)} ctx={c} />).replaceAll("<!-- -->", "");   // useMe() is null on the server

describe("Plans first paint", () => {
  it("billing configured, signed out: Start trial links to sign-up, never a disabled Coming soon", () => {
    const h = html();
    expect(h).not.toContain("Coming soon");
    expect(h).not.toMatch(/<button[^>]*disabled/);
    // #32: the chosen plan and period ride through sign-up and back to that plan's checkout
    expect(h).toContain(`href="/signup?next=${encodeURIComponent("/pricing?start=pro_yearly")}"`);
    expect(h).toContain(`href="/signup?next=${encodeURIComponent("/pricing?start=premium_yearly")}"`);
  });

  it("Start trial says how long the trial is, on the Yearly view the page opens on and on Monthly (Dec 23)", () => {
    render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    for (const period of ["Yearly", "Monthly"]) {
      fireEvent.click(screen.getByRole("radio", { name: new RegExp(`^${period}`) }));
      // ... and what is charged after it, in the card's own price for that period (Jan 1)
      for (const id of ["pro", "premium"]) {
        const price = screen.getByTestId(`price-period-${id}`).textContent!;
        expect(screen.getByTestId(`trial-note-${id}`).textContent).toBe(`New here? Your first 7 days are free, then ${price} a ${period === "Yearly" ? "year" : "month"}. Cancel anytime.`);
      }
      expect(document.body.textContent!.match(/7.day/g)).toHaveLength(2);   // once per paid card, not twice on Monthly
    }
    expect(TRIAL_NOTE).toContain("7 days");
    expect(screen.queryByTestId("trial-note-free")).toBeNull();
    cleanup();
  });

  it("no trial line where the button doesn't start one: demo, Coming soon, a paying user", () => {
    for (const c of [{ ...ctx, demo: true }, { ...ctx, billing: false }, { ...ctx, signedIn: true, tier: "pro" as const }]) {
      expect(html(c)).not.toContain("trial-note-");
    }
    expect(html({ ...ctx, signedIn: true })).toContain("trial-note-pro");   // signed in on Free: the button is still Start trial
  });

  it("an account that already had its trial: the buttons name the plan, and nothing offers a trial (Dec 23)", () => {
    const h = html({ ...ctx, signedIn: true, trialed: true });
    expect(h).toMatch(/data-testid="checkout-pro"[^>]*>(?:<!--[^>]*-->)*Get Pro</);
    expect(h).toMatch(/data-testid="checkout-premium"[^>]*>(?:<!--[^>]*-->)*Get Premium</);
    expect(h).not.toContain("Start trial");
    expect(h).not.toContain("trial-note-");
    expect(h).not.toMatch(/7 days/);
  });

  it("a Free account that never had a trial, and a signed-out visitor, still see Start trial", () => {
    expect(html({ ...ctx, signedIn: true, trialed: false })).toMatch(/data-testid="checkout-pro"[^>]*>(?:<!--[^>]*-->)*Start trial</);
    expect(html({ ...ctx, signedIn: false, trialed: true })).toContain("trial-note-pro");   // signed out: nobody's trial is known
    expect(html()).toMatch(/data-testid="start-trial-pro"[^>]*>Start trial</);
  });

  it("billing not configured: Coming soon is the real state", () => {
    expect(html({ ...ctx, billing: false })).toContain("Coming soon");
  });

  it("signed in on Pro: Your plan on Pro and a checkout button on Premium", () => {
    const h = html({ ...ctx, signedIn: true, tier: "pro" });
    expect(h).toContain('href="/account"');
    expect(h).toContain('data-testid="checkout-premium"');
    expect(h).not.toContain("Coming soon");
  });

  it("Start free goes to /signup (signed out, and with accounts off)", () => {
    expect(html()).toMatch(/<a href="\/signup"[^>]*>Start free</);
    expect(html({ ...ctx, auth: false, billing: false })).toMatch(/<a href="\/signup"[^>]*>Start free</);
  });

  it("a signed-in Free user sees Your plan instead of Start free", () => {
    expect(html({ ...ctx, signedIn: true })).not.toContain("Start free");
  });

  // Dec 27: a paying member saw "Start free" on the Free card, a link to sign-up for someone signed in
  it("a member on Pro or Premium: the Free card says it is included and goes to Account, never to sign-up", () => {
    for (const tier of ["pro", "premium"] as const) {
      const h = html({ ...ctx, signedIn: true, tier });
      expect(h, tier).not.toContain("Start free");
      expect(h, tier).not.toContain('href="/signup"');
      expect(h, tier).toMatch(/<a[^>]*href="\/account"[^>]*data-testid="included-free"[^>]*>Included in your plan</);
    }
    expect(html({ ...ctx, demo: true, signedIn: true, tier: "premium" })).toContain("Start free");   // demo mode: as before
  });
});

describe("yearly savings follow the prices", () => {
  it("rounds down per plan from monthly × 12", () => {
    expect(yearlySavingPct(11.99, 99.99)).toBe(30);    // 1 - 99.99 / 143.88 = 30.5%
    expect(yearlySavingPct(19.99, 169.99)).toBe(29);   // 1 - 169.99 / 239.88 = 29.1%
    expect(yearlySavingPct(10, 90)).toBe(25);
    expect(yearlySavingPct(10, 120)).toBe(0);
    expect(yearlySavingPct(10, 150)).toBe(0);
    expect(yearlySavingPct(0, 0)).toBe(0);
  });

  it("the labels on the page are computed from config/site.json prices", () => {
    const s = yearlySavings(SITE.prices);
    const h = html();
    // UI v2 toggle: "Yearly · 2 months free", the whole months the yearly price saves (Pro), computed from the same prices
    expect(MONTHS_FREE).toBe(Math.round((SITE.prices.pro_monthly * 12 - SITE.prices.pro_yearly) / SITE.prices.pro_monthly));
    expect(h).toContain(`Yearly · ${MONTHS_FREE} months free`);
    // per-plan labels render with the yearly toggle; check the computed values the cards use
    expect(s.pro).toBe(yearlySavingPct(SITE.prices.pro_monthly, SITE.prices.pro_yearly));
    expect(s.premium).toBe(yearlySavingPct(SITE.prices.premium_monthly, SITE.prices.premium_yearly));
  });

  it("the Yearly toggle shows each plan's own saving: Pro 30%, Premium 29% at the owner's prices", () => {
    render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    fireEvent.click(screen.getByRole("radio", { name: /Yearly/ }));
    expect(screen.getByTestId("save-pro").textContent).toBe(` · save ${yearlySavings(SITE.prices).pro}%`);
    expect(screen.getByTestId("save-premium").textContent).toBe(` · save ${yearlySavings(SITE.prices).premium}%`);
    if (SITE.prices.pro_monthly === 11.99 && SITE.prices.pro_yearly === 119.99) expect(screen.getByTestId("save-pro").textContent).toContain("save 16%");
  });

  it("changing a price moves the label", () => {
    expect(yearlySavings({ ...SITE.prices, pro_yearly: SITE.prices.pro_monthly * 6 }).pro).toBe(50);
    expect(yearlySavings({ ...SITE.prices, premium_monthly: 20, premium_yearly: 180 }).premium).toBe(25);
  });
});

// Dec 26: on a weak signal Pricing is on screen about five seconds before its scripts, and the Monthly/Yearly switch is the first thing on
// it. "Monthly" tapped in that gap did nothing, then or later. Until the scripts arrive it is a link to a mark in the address; the tap is
// done when they arrive.
describe("Monthly tapped before the scripts arrive", () => {
  const server = () => { const el = document.createElement("div"); document.body.appendChild(el); el.innerHTML = renderToString(<Plans bodies={planBodies(15)} ctx={ctx} />); return el; };
  const arrive = async (el: HTMLElement) => { await act(async () => { render(<Plans bodies={planBodies(15)} ctx={ctx} />, { container: el, hydrate: true }); }); };
  const reset = () => { cleanup(); document.body.innerHTML = ""; sessionStorage.clear(); window.history.replaceState(null, "", "/pricing"); };
  const monthly = () => screen.getByRole("radio", { name: "Monthly" });

  it("in the server's HTML, Monthly is a link to its mark; Yearly is the chosen one", () => {
    const el = server();
    const early = el.querySelector("[data-testid='period-monthly']")!;
    expect([early.tagName, early.getAttribute("role"), early.getAttribute("aria-checked"), early.getAttribute("href"), early.textContent?.trim()]).toEqual(["A", "radio", "false", `#${EARLY_MONTHLY}`, "Monthly"]);
    expect(el.querySelector(`#${EARLY_MONTHLY}`)!.hasAttribute("hidden")).toBe(true);
    expect(el.querySelector("button[role='radio'][aria-checked='true']")!.textContent).toContain("Yearly");
    reset();
  });
  it("in the server's HTML each paid plan has a yearly and a monthly sign-up link; once the scripts arrive, one", async () => {
    const el = server();
    for (const id of ["pro", "premium"]) {
      expect(decodeURIComponent(el.querySelector(`[data-testid='start-trial-${id}']`)!.getAttribute("href")!)).toBe(`/signup?next=/pricing?start=${id}_yearly`);
      const m = el.querySelector(`[data-testid='start-trial-${id}-early-monthly']`)!;
      expect(decodeURIComponent(m.getAttribute("href")!)).toBe(`/signup?next=/pricing?start=${id}_monthly`);
      expect(m.parentElement!.className).toContain("hidden");   // there only when "Monthly" was tapped (the mark in the address)
    }
    await arrive(el);
    expect(el.querySelectorAll("[data-testid$='-early-monthly']").length).toBe(0);
    expect(el.querySelectorAll("[data-testid^='start-trial-']").length).toBe(2);
    reset();
  });
  it("tapped early: when the scripts arrive the prices are monthly, the mark is out of the address, and the choice is kept for later", async () => {
    const el = server();
    window.history.replaceState(null, "", `/pricing#${EARLY_MONTHLY}`);
    await arrive(el);
    expect(monthly().getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("price-period-pro").textContent).toBe(`$${SITE.prices.pro_monthly}`);
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/pricing");
    expect(sessionStorage.length).toBe(1);   // the same memory a tap on Monthly leaves
    reset();
  });
  it("it is one and the same control before and after the scripts: no tap can fall between two", async () => {
    const el = server();
    const before = el.querySelector("[data-testid='period-monthly']");
    await arrive(el);
    expect(monthly()).toBe(before);
    reset();
  });
  it("the mark arriving a moment after the scripts have started is acted on too", async () => {
    const el = server();
    await arrive(el);
    expect(monthly().getAttribute("aria-checked")).toBe("false");
    await act(async () => { window.location.hash = `#${EARLY_MONTHLY}`; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(monthly().getAttribute("aria-checked")).toBe("true");
    expect(window.location.hash).toBe("");
    reset();
  });
  it("once the scripts are there, what made it look tapped is gone: the switch is never left dimmed", async () => {
    const el = server();
    window.history.replaceState(null, "", `/pricing#${EARLY_MONTHLY}`);
    await arrive(el);
    expect(document.getElementById(EARLY_MONTHLY)).toBeNull();
    reset();
  });
  it("after the scripts a tap is answered in place, and the address is left alone", async () => {
    const el = server();
    await arrive(el);
    const tap = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => { monthly().dispatchEvent(tap); });
    expect(tap.defaultPrevented).toBe(true);   // the link is not followed
    expect(window.location.hash).toBe("");
    expect(monthly().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: /Yearly/ }));
    expect(monthly().getAttribute("aria-checked")).toBe("false");
    fireEvent.keyDown(monthly(), { key: " " });   // Space, as on the button it replaced
    expect(monthly().getAttribute("aria-checked")).toBe("true");
    reset();
  });
  it("not tapped: the page opens on Yearly as before", async () => {
    const el = server();
    await arrive(el);
    expect(screen.getByRole("radio", { name: /Yearly/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("price-period-pro").textContent).toBe(`$${SITE.prices.pro_yearly}`);
    expect(sessionStorage.length).toBe(0);
    reset();
  });
  it("some other mark in the address is left alone", async () => {
    const el = server();
    window.history.replaceState(null, "", "/pricing#compare");
    await arrive(el);
    expect(window.location.hash).toBe("#compare");
    expect(screen.getByRole("radio", { name: /Yearly/ }).getAttribute("aria-checked")).toBe("true");
    reset();
  });
});

// Dec 26: each card's full list opens from a line that read "Everything in Pro", with nothing to say it opens: a stray label on the Pro
// card, and on Premium's the line right under a bullet of nearly the same words.
describe("plan cards: the full list says it opens", () => {
  it("each card's line asks to be tapped, names its own plan, and carries an arrow", () => {
    const { container } = render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    const lines = [...container.querySelectorAll("details > summary")];
    expect(lines.map((x) => x.textContent).sort()).toEqual(["See everything in Free", "See everything in Premium", "See everything in Pro"]);   // Pro's card comes first
    for (const x of lines) expect(x.querySelector("svg[aria-hidden='true']")).toBeTruthy();
    cleanup();
  });
  it("Premium's bullet and its line no longer read alike", () => {
    const { container } = render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    const card = container.querySelector(`section[aria-labelledby="plan-premium"]`)!;
    expect([...card.querySelectorAll("li")].map((li) => li.textContent)).toContain("Everything in Pro");
    expect(card.querySelector("summary")!.textContent).toBe("See everything in Premium");
    cleanup();
  });
});

// QA-D (Nov 21): Combos and Kalshi are live; each plan card lists them where lib/entitlements and lib/beta grant them
// (Combos: Premium; Kalshi markets: every signed-in plan). Neither says "coming soon".
describe("plan cards: Combos and Kalshi follow the entitlements", () => {
  it("Parlays on Premium only, Kalshi on every card (Premium via 'Everything in Pro'), neither 'coming soon'", () => {
    const { container } = render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    for (const tier of ["free", "pro", "premium"] as const) {
      const card = container.querySelector(`section[aria-labelledby="plan-${tier}"]`)!;
      const items = [...card.querySelectorAll("li")].map((li) => li.textContent ?? "");
      const combos = items.filter((t) => /^Parlays/.test(t));
      expect(combos.length, tier).toBe(can(tier, "combos") ? 1 : 0);
      expect(items.some((t) => /^Search Kalshi bets/.test(t)) || items.includes("Everything in Pro"), tier).toBe(true);
      for (const t of [...combos, ...items.filter((x) => /Kalshi/.test(x))]) expect(t, tier).not.toMatch(/coming soon/i);
    }
  });
});

// #39 (Marc, Nov 20): plan cards and the /pricing compare table list only features that have shipped.
describe("#39 only shipped features are sold", () => {
  it("no plan card item is 'coming soon' or names the unreleased Chrome extension", () => {
    const { container } = render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    const items = [...container.querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(items.length).toBeGreaterThan(10);
    for (const t of items) expect(t).not.toMatch(/coming soon|chrome extension/i);
  });
  it("the compare table has no 'Coming soon' row", () => {
    const src = readFileSync("app/pricing/page.tsx", "utf8");
    const start = src.indexOf("const rows =");
    const table = src.slice(start, src.indexOf("];", start));
    expect(table).toContain("Saved views");
    expect(table).not.toMatch(/coming soon|chrome extension/i);
  });
  it("the Kalshi search bullet is in a bettor's words on the Free and Pro cards (Dec 24)", () => {
    const { container } = render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    const items = [...container.querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(items.filter((t) => t === "Search Kalshi bets by team or topic")).toHaveLength(2);
    for (const t of items) expect(t).not.toMatch(/markets in search|All markets/);
  });
});

// Dec 24: pick Monthly, go to sign-up or Stripe, come back: the page had reset to Yearly and the price in front of you changed.
describe("the period you picked is kept for the tab", () => {
  it("Monthly stays chosen when the page is opened again; a fresh tab opens on Yearly", () => {
    cleanup();   // earlier cases in this file leave their cards mounted
    sessionStorage.clear();
    const first = render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    expect(first.getByRole("radio", { name: /Yearly/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(first.getByRole("radio", { name: "Monthly" }));
    first.unmount();
    const again = render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    expect(again.getByRole("radio", { name: "Monthly" }).getAttribute("aria-checked")).toBe("true");
    expect(again.getByTestId("price-period-pro").textContent).toBe("$11.99");
    fireEvent.click(again.getByRole("radio", { name: /Yearly/ }));
    again.unmount();
    const third = render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    expect(third.getByRole("radio", { name: /Yearly/ }).getAttribute("aria-checked")).toBe("true");
    third.unmount();
    sessionStorage.clear();
  });
});


// Dec 27: the Compare plans table under the cards showed the monthly price whatever was chosen. The cards' wrapper now carries the choice
// (data-period) and the page's table shows the matching price in CSS.
describe("the chosen period is on the wrapper, for the Compare plans table", () => {
  it("yearly as the page opens (and in the server's HTML), monthly after the tap, yearly again after Yearly", () => {
    expect(html()).toContain('data-period="yearly"');
    cleanup();
    const { container } = render(<Plans bodies={planBodies(15)} ctx={ctx} />);
    const period = () => container.querySelector("[data-period]")!.getAttribute("data-period");
    expect(period()).toBe("yearly");
    fireEvent.click(screen.getByTestId("period-monthly"));
    expect(period()).toBe("monthly");
    fireEvent.click(screen.getByRole("radio", { name: /Yearly/ }));
    expect(period()).toBe("yearly");
    cleanup();
  });
  it("the table's header has both prices and shows the one for the wrapper's period", () => {
    const page = readFileSync("app/pricing/page.tsx", "utf8");
    expect(page).toContain('className="group/pricing ');
    // …and the one for "Monthly" tapped before the code is running, which is a mark in the address until then (Jan 2)
    expect(page).toContain('<span data-price="yearly" className="group-has-[[data-period=monthly]]/pricing:hidden [html:has(#monthly:target)_&]:hidden">{usd(yearly)}/yr</span>');
    expect(page).toContain('<span data-price="monthly" className="hidden group-has-[[data-period=monthly]]/pricing:inline [html:has(#monthly:target)_&]:inline">{usd(monthly)}/mo</span>');
    expect(page).not.toMatch(/Pro · \{usd\(SITE\.prices\.pro_monthly\)\}\/mo/);
  });
});

describe("the button on the member's own plan (Jan 2)", () => {
  it("says 'Your plan' on the period they pay by, and how it is billed on the other", async () => {
    const { yourPlanText } = await import("./Plans");
    expect(yourPlanText("month", false)).toBe("Your plan");
    expect(yourPlanText("month", true)).toBe("Your plan · billed monthly");
    expect(yourPlanText("year", true)).toBe("Your plan");
    expect(yourPlanText("year", false)).toBe("Your plan · billed yearly");
    for (const annual of [true, false]) { expect(yourPlanText(null, annual)).toBe("Your plan"); expect(yourPlanText(undefined, annual)).toBe("Your plan"); }   // a gifted plan: no period known
  });
  it("a member who pays monthly gets the page on Monthly; everyone else on Yearly", () => {
    const member = { ...ctx, signedIn: true, tier: "pro" as const };
    expect(html({ ...member, interval: "month" })).toContain('data-period="monthly"');
    expect(html({ ...member, interval: "year" })).toContain('data-period="yearly"');
    expect(html({ ...member, interval: null })).toContain('data-period="yearly"');
    expect(html({ ...ctx, signedIn: true, interval: "month" })).toContain('data-period="yearly"');   // on Free: nothing of theirs to open on
    expect(html()).toContain('data-period="yearly"');
  });
});
