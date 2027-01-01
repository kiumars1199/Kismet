// M2b: while nothing validates, none of "Best bet(s)", "TOP PICK", "edge", "value", "worth it" or a star rating appears in what the
// product says. Checked over the copy constants and the components this change touches (rendered), plus the one honest line.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { honestHits, HONEST_BANNED } from "@/lib/banned";
import { RANGES, rangePatch } from "@/lib/ice-home";
import { FilterState } from "@/lib/filters/state";
import { buildStore, loadRaw } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";

vi.mock("@/lib/telemetry", () => ({ track: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));   // the Polymarket row carries the state line (VenueAvailability)
vi.mock("@/components/market/drawer", () => ({ useOpenDrawer: () => ({ open: () => {} }), drawerHref: (id: string) => `/m/${id}` }));

const { HONEST_LINE, honestLine, LIST_NAME, NO_PICKS_LINE, NO_PICKS_TITLE } = await import("@/lib/zeroPicks");
const { SALES_TABS, TABS } = await import("@/components/shell/nav");
const { FREE_BETS_LINE, FREE_BETS_PHRASE } = await import("@/lib/entitlements");
const { HEADLINE, NO_RISK, SENTENCE, STEPS, faq } = await import("@/components/landing/Landing");
const { PLANS, SHORT } = await import("@/components/pricing/plan-copy");
const { PRESETS } = await import("@/lib/alerts-presets");
const { digestEmail } = await import("@/lib/email/digest-templates");
const { welcomeEmail } = await import("@/lib/email/lifecycle-templates");
const { IceRow, IceEmpty, PayoutTabs } = await import("@/components/screener/IceHome");
const { LockedBets } = await import("@/components/screener/LockedBets");
const { BestBetsHeading } = await import("@/components/screener/BestBetsHeading");
const { SearchNoBest } = await import("@/components/screener/IceSearch");
const { nonPickSentence } = await import("@/components/market/IceDetail");
const { message } = await import("@/lib/alerts");
const { chanceLine } = await import("@/lib/ice-home");

const bad = (label: string, text: string) => expect(honestHits(text), `${label}: ${text.slice(0, 80)}`).toEqual([]);
const flat = (x: unknown): string[] => (typeof x === "string" ? [x] : Array.isArray(x) ? x.flatMap(flat) : x && typeof x === "object" ? Object.values(x).flatMap(flat) : []);

describe("the checker itself", () => {
  it("catches each banned word as a whole word, case-insensitive, 'Best bets' included", () => {
    for (const t of ["Best bet", "best bets", "TOP PICK", "an edge", "Edge", "good value", "Worth it", "★★★", "3 stars", "star rating", "More stars means"]) expect(honestHits(t).length, t).toBeGreaterThan(0);
    for (const t of ["knowledge", "event", "pledge", "evaluate", "Most likely", "No bet beats its price right now", "starting", "pick a payout", "Star a bet to save it"]) expect(honestHits(t), t).toEqual([]);
    expect(HONEST_BANNED.length).toBe(6);
  });
});

describe("copy constants", () => {
  it("the honest line is the one the spec asks for", () => {
    expect(HONEST_LINE).toBe("No bet beats its price right now. These are the most likely winners at each payout.");
    expect(`${NO_PICKS_TITLE}. ${NO_PICKS_LINE}`).toBe(HONEST_LINE);
    expect(LIST_NAME).toBe("Most likely");
  });
  it("Today's line says the order the list is in: long shots are never called the most likely winners (Dec 28)", () => {
    expect(honestLine({ key: "win_prob", dir: "desc" })).toBe(HONEST_LINE);
    expect(honestLine({ key: "pays", dir: "desc" })).toBe("No bet beats its price right now. Biggest payouts first.");
    expect(honestLine({ key: "closes", dir: "asc" })).toBe("No bet beats its price right now. Closing soonest first.");
    expect(honestLine({ key: "volume", dir: "desc" })).toBe("No bet beats its price right now.");
  });
  it("tabs, titles, landing, plans, presets and emails say none of it", () => {
    for (const [label, v] of Object.entries({
      HONEST_LINE, LIST_NAME, FREE_BETS_LINE, FREE_BETS_PHRASE, HEADLINE, SENTENCE, NO_RISK, STEPS, faq: faq("15 minutes behind"),
      tabs: TABS.map((t) => t.label), sales: SALES_TABS.map((t) => t.label), plans: PLANS, short: SHORT, presets: PRESETS,
    })) for (const t of flat(v)) bad(label, t);
  });
  it("the home tab is Today (its list is named LIST_NAME on the page), and nothing calls it Best bets", () => {
    expect(TABS[0]!.label).toBe("Today");
    expect(LIST_NAME).toBe("Most likely");
  });
  it("the digest and the welcome email, with chance lines, say none of it", () => {
    const bet = { id: "1", title: "NBA · Heat vs Celtics", outcome: "Heat", ask: 0.7, fee: 0.01, pays: "1.41x", win_prob: 0.8, side_index: 0 as const, closes_at: 0, chance_line: "Sharp sportsbooks: 72%" };
    const e = digestEmail({ to: "a@b.c", bets: [bet, { ...bet, id: "2", chance_line: "Market price: 71%" }], unsubscribeUrl: "https://x/u", now: 0 });
    for (const t of [e.subject, e.text, e.html.replace(/<[^>]+>/g, " ")]) bad("digest", t);
    expect(e.text).toContain("Sharp sportsbooks: 72%");
    expect(e.text).toContain("Market price: 71%");
    const w = welcomeEmail("a@b.c", "https://x/u");
    for (const t of [w.subject, w.text, w.html.replace(/<[^>]+>/g, " ")]) bad("welcome", t);
  });
  it("an alert for a bet that isn't a pick carries the chance line, not an estimate", async () => {
    const store = buildStore(await loadRaw());
    const m = store.markets.find((x) => !x.tier)!;
    const msg = message(m, m.best, "America/New_York");
    expect(msg).toContain(chanceLine(m, m.best));
    bad("alert", msg);
    expect(msg).not.toMatch(/estimated return|won \d+% before/);
  });
  it("the detail's sentences for a non-pick, both bases", () => {
    bad("detail sharp", nonPickSentence({ p: 0.72, basis: "sharp" }, 0.68));
    bad("detail market", nonPickSentence({ p: 0.72, basis: "market" }, 0.7));
  });
});

describe("rendered components", () => {
  it("a home row is the plain open-bet row: payout, title, one chance line, no badge, no stars", async () => {
    const store = { ...buildStore(await loadRaw()) };
    store.meta = { ...store.meta, tiers: { best: 0, edge: 1 } };
    for (const r of RANGES) {
      const rows = apply(store, FilterState.parse({ view: "flags", ...rangePatch(r), group_by_event: false, page_size: 5 })).rows;
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        const html = renderToStaticMarkup(createElement(IceRow, { r: row, top: true, plain: true }));
        const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
        bad("row", text);
        expect(html).toContain('data-honest="1"');
        expect(text).toMatch(/\d{1,2}% chance · pays \d+(\.\d+)?x/);   // step 7: the Kalshi card's line
        expect(html).toMatch(/data-chance-basis="(sharp|market)"/);   // and where the chance comes from, in "Why this bet?"
        expect(text).toContain("Why this bet?");
        expect(text).not.toMatch(/TOP PICK|¢/);
        expect(html).not.toContain('data-top="1"');
      }
    }
  });
  it("an empty Today blames the filters only when some are on (Jan 1)", () => {
    const state = FilterState.parse({ ...rangePatch(RANGES[0]) });
    const text = (allEmpty: boolean, onClear?: () => void, mine = false) =>
      renderToStaticMarkup(createElement(IceEmpty, { state: { ...state, ...(mine ? { watchlisted_only: true } : {}) }, counts: [0, allEmpty ? 0 : 4, 0], set: () => {}, allEmpty, onClear })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text(true)).toContain("Nothing is open to bet on at the moment.");
    expect(text(true)).not.toContain("Clear filters");
    expect(text(true, () => {})).toMatch(/No bets fit your filters.*Clear filters/);
    expect(text(true, () => {})).not.toContain("Nothing is open");
    expect(text(false, () => {})).toMatch(/Nothing in this range fits the filters you have on\..*Clear filters.*See /);
    expect(text(true, () => {}, true)).toMatch(/No open bets from My list.*Clear filters/);
  });
  it("the tabs, the empty state, the locked card, the heading and the search note", () => {
    const set = () => {};
    const state = FilterState.parse({ ...rangePatch(RANGES[0]) });
    const out = [
      renderToStaticMarkup(createElement(PayoutTabs, { state, counts: [3, 2, 1], set })),
      renderToStaticMarkup(createElement(IceEmpty, { state, counts: [0, 0, 0], set, allEmpty: true })),
      renderToStaticMarkup(createElement(IceEmpty, { state, counts: [0, 4, 0], set, allEmpty: false })),
      renderToStaticMarkup(createElement(LockedBets, { total: 40, shown: 9, daily: 3 })),
      renderToStaticMarkup(createElement(LockedBets, { total: 40, shown: 0, daily: 3, topic: "Soccer" })),
      renderToStaticMarkup(createElement(BestBetsHeading, { total: 40, shown: 9, onShowAll: set })),
      renderToStaticMarkup(createElement(BestBetsHeading, { total: 40, shown: 0, sample: true, daily: 3, onShowAll: set })),
      renderToStaticMarkup(createElement(SearchNoBest, { q: "browns", firstOther: null })),
      renderToStaticMarkup(createElement(SearchNoBest, { q: "browns" })),
      renderToStaticMarkup(createElement(SearchNoBest, { q: "browns", firstOther: null, onClear: () => {} })),
    ].map((h) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
    for (const t of out) bad("component", t);
    expect(out[5]).toContain("Today");
    expect(out[3]).toContain("See every bet in each range");
  });
});

describe("the validated-pick UI is still in the code, behind the gate", () => {
  it("a row that passes the one pick rule shows our own estimate (no badge); the same row shows the sharp or market chance when the response says nothing validates", async () => {
    const store = buildStore(await loadRaw());
    const row = apply(store, FilterState.parse({ view: "flags", ...rangePatch(RANGES[0]), group_by_event: false, page_size: 1 })).rows[0]!;
    const pick = renderToStaticMarkup(createElement(IceRow, { r: row, top: true })).replace(/<[^>]+>/g, " ");
    expect(pick).not.toContain("TOP PICK");   // step 7: no badge on the one card shape
    expect(pick).toContain("our own estimate");
    const plain = renderToStaticMarkup(createElement(IceRow, { r: row, top: true, plain: true })).replace(/<[^>]+>/g, " ");
    expect(plain).not.toContain("our own estimate");
    expect(plain).toMatch(/sharp sportsbooks give|market.{1,6}s own price/);
  });
});
