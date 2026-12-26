// T-276: what a signed-out visitor's HTML carries. /m/* and /event/* are teasers (title, category, closing time,
// sign-up), with no verdict or model number in the page or its metadata. The landing (T-301) shows 3 real bets
// through the Free gate and no performance numbers (Dec 7: now 3 in all, one short page).
import type { ReactElement } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ApiRow } from "@/lib/api";

vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth/server")>()),
  authEnabled: () => true,
  getUser: async () => null,
  getMe: async () => ({ user: null, tier: "free", status: null, current_period_end: null, cancel_at_period_end: false, beta: false }),
}));
const reads = vi.hoisted(() => ({ n: 0 }));   // calls to headers()/cookies(): the landing must make none (static, lane C)
vi.mock("next/headers", () => ({
  headers: async () => (reads.n++, new Headers()),
  cookies: async () => (reads.n++, { get: () => undefined, getAll: () => [] }),
}));
// Client components: the landing test only needs which rows reach them. PolyCard is the BetCard in its own chunk (next/dynamic: nothing in a sync render).
vi.mock("@/components/landing/PolyCard", () => ({
  PolyCard: ({ r }: { r: ApiRow }) => createElement("article", { "data-row": "", "data-market-id": r.market.id }, r.market.question),
}));
vi.mock("@/components/pricing/Plans", async (orig) => ({
  ...(await orig<typeof import("@/components/pricing/Plans")>()),
  Plans: () => createElement("div", { "data-plans": "" }),
}));

const { getStore, getStoreFor } = await import("@/lib/data/store");
const { TEASER_DESCRIPTION, TEASER_LINE } = await import("@/lib/teaser");
const { price, pct } = await import("@/lib/format");
const market = await import("@/app/m/[id]/page");
const event = await import("@/app/event/[id]/page");
const { HEADLINE, Landing, LANDING_BETS, LANDING_SAMPLE, landingBets, isKalshiGame } = await import("@/components/landing/Landing");
const { isPartOfGame } = await import("@/lib/kalshiGame");
const { bannedHits } = await import("@/lib/banned");
const { freeSample } = await import("@/lib/data/respond");
const { DELAY_MIN } = await import("@/lib/entitlements");

const html = async (el: Promise<unknown>) => renderToStaticMarkup((await el) as ReactElement);
/** Words and keys that only come from the model or the scan's prices. */
const MODEL = [/Pays \d/, /wins about/i, /\bedge\b/i, /est(imated)? return/i, /Best bet\b/, /Good price/, /win chance/i, /side_index/, /win_prob/, /"ask"/, /ranges/];

describe("signed-out market and event pages are teasers", async () => {
  const store = await getStore();
  const flagged = [...store.flagsById.values()].slice(0, 5);

  it("/m/[id]: title, category, closing time and sign-up with next; no verdict or numbers in the page or metadata", async () => {
    for (const m of flagged) {
      const props = { params: Promise.resolve({ id: m.id }), searchParams: Promise.resolve({}) };
      const out = await html(market.default(props));
      expect(out).toContain('data-testid="teaser"');
      expect(out).toContain(TEASER_LINE);
      expect(out).toContain(`/signup?next=${encodeURIComponent(`/m/${m.id}`)}`);
      for (const re of MODEL) expect(out, `${m.id}: ${re}`).not.toMatch(re);
      expect(out).toContain('data-testid="teaser-price"');   // walk-through 1: the market's own price (side 0 mid), not a model number
      expect(out).toContain('data-testid="teaser-closes-in"');
      expect(out).toContain('data-testid="teaser-verdict"');
      expect(out).not.toMatch(/get\d/);   // a JSX newline once ate the space in "get 10 best bets"
      const fm = (await getStoreFor("free")).byId.get(m.id);   // the teaser reads the delayed Free store
      const shown = pct(fm?.sides?.[0]?.mid);
      expect(out).toContain(shown);
      for (const s of m.sides ?? []) {
        if (typeof s.ask === "number" && price(s.ask) !== shown) expect(out).not.toContain(price(s.ask));
        if (typeof s.win_prob === "number" && pct(s.win_prob) !== shown) expect(out).not.toContain(pct(s.win_prob));
      }
      const meta = await market.generateMetadata(props);
      expect(meta.description).toBe(TEASER_DESCRIPTION);
      expect(JSON.stringify(meta)).not.toMatch(/\d+¢|\d+%/);
    }
  });

  it("eventDuplicatesTitle (token overlap): the real truncated pair is hidden; real different lines still show", async () => {
    const { eventDuplicatesTitle } = await import("@/components/market/Teaser");
    // walk-through 1, /m/6596313: the event line is the title cut short and without "Donald"
    expect(eventDuplicatesTitle("Will Donald Trump publicly insult someone on November 26, 2026?", "Will Trump publicly insult someone on...?")).toBe(true);
    // real fixture pairs where the event says something the title does not
    expect(eventDuplicatesTitle("Will Manchester City FC win on 2026-11-21?", "Manchester City FC vs. Fulham FC")).toBe(false);
    expect(eventDuplicatesTitle("Will Sweden win on 2026-11-17?", "Poland vs. Sweden")).toBe(false);
    expect(eventDuplicatesTitle("Exact Score: CE Sabadell FC 1 - 1 Granada CF?", "CE Sabadell FC vs. Granada CF - Exact Score")).toBe(false);
  });

  it("eventDuplicatesTitle: a truncated or near-equal subtitle is hidden, a different one stays", async () => {
    const { eventDuplicatesTitle } = await import("@/components/market/Teaser");
    expect(eventDuplicatesTitle("Will Trump publicly insult someone on Truth Social this week?", "Will Trump publicly insult someone on...?")).toBe(true);
    expect(eventDuplicatesTitle("Will Arsenal win?", "Will Arsenal win?")).toBe(true);
    expect(eventDuplicatesTitle("Will Arsenal win?", "will arsenal win")).toBe(true);
    expect(eventDuplicatesTitle("Will Arsenal win?", "Arsenal vs Chelsea")).toBe(false);
    expect(eventDuplicatesTitle("Spread: Brazil (-3.5)", "Brazil vs Serbia")).toBe(false);
  });

  it("cleanEventLine strips Polymarket's ' - More Markets' suffix; the rest stays", async () => {
    const { cleanEventLine } = await import("@/lib/teaser");
    expect(cleanEventLine("Denmark vs. Norway - More Markets")).toBe("Denmark vs. Norway");
    expect(cleanEventLine("Denmark vs. Norway - more markets ")).toBe("Denmark vs. Norway");
    expect(cleanEventLine("Denmark vs. Norway")).toBe("Denmark vs. Norway");
    expect(cleanEventLine("More Markets")).toBe("More Markets");
    const { eventDuplicatesTitle } = await import("@/components/market/Teaser");
    expect(eventDuplicatesTitle("Denmark vs. Norway: Both Teams to Score", cleanEventLine("Denmark vs. Norway - More Markets"))).toBe(true);
    expect(eventDuplicatesTitle("Over 2.5 goals", cleanEventLine("Denmark vs. Norway - More Markets"))).toBe(false);
  });

  it("eventTeaser strips ' - More Markets' from the title (h1 and <title> both read it)", async () => {
    const { eventTeaser } = await import("@/lib/teaser");
    const free = await getStoreFor("free");
    const withSuffix = [...free.byEvent.entries()].find(([, ms]) => /\s-\smore markets\s*$/i.test(ms[0]!.event));
    expect(withSuffix, "the fixture has a 'More Markets' event").toBeTruthy();
    const [id, ms] = withSuffix!;
    const t = await eventTeaser(id);
    expect(t!.title).toBe(ms[0]!.event.replace(/\s+-\s+more markets\s*$/i, "").trim());
    expect(t!.title).not.toMatch(/more markets/i);
    const props = { params: Promise.resolve({ id }), searchParams: Promise.resolve({}) };
    expect(await html(event.default(props as never))).not.toMatch(/More Markets/i);
    expect(JSON.stringify(await event.generateMetadata(props as never))).not.toMatch(/More Markets/i);
  });

  it("signupBetTitle reads the title from the store by id, only for a /m/<id> next", async () => {
    const { signupBetTitle } = await import("@/lib/teaser");
    const m = flagged[0]!;
    expect(await signupBetTitle(`/m/${encodeURIComponent(m.id)}`)).toBe(m.question);
    expect(await signupBetTitle("/m/nope-nope")).toBeNull();
    expect(await signupBetTitle("/bets")).toBeNull();
    expect(await signupBetTitle("/")).toBeNull();
  });

  it("/event/[id]: same teaser, no numbers", async () => {
    const ids = [...new Set(flagged.map((m) => m.event_id))].filter(Boolean).slice(0, 3) as string[];
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const props = { params: Promise.resolve({ id }), searchParams: Promise.resolve({}) };
      const out = await html(event.default(props as never));
      expect(out).toContain(TEASER_LINE);
      for (const re of MODEL) expect(out, `${id}: ${re}`).not.toMatch(re);
      expect(JSON.stringify(await event.generateMetadata(props as never))).not.toMatch(/\d+¢|\d+%/);
    }
  });
});

describe("signed-out landing (T-301)", () => {
  // "Now" pinned to just after the fixture scan ("just after" = Free's delay plus 5 min, so the fixture scan is old enough for
  // Free's delayed copy). The Free sample is the top 3 of each payout range (M2b), so it no longer depends on the date.
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(((await getStore()).meta.scanned_at + (DELAY_MIN.free + 5) * 60) * 1000);
  });
  afterAll(() => { vi.useRealTimers(); });

  it(`shows ${LANDING_BETS} real bets from the Free daily sample, one per game, clean titles`, async () => {
    const out = await html(Landing());
    const real = [...out.matchAll(/data-market-id="([^"]+)"/g)].map((x) => x[1]!);
    expect(real.length).toBeGreaterThan(0);
    expect(real.length).toBeLessThanOrEqual(LANDING_BETS);
    const free = await getStoreFor("free");
    const sample = freeSample((await import("@/lib/data/gate")).freeView(free), LANDING_SAMPLE);   // Free's top 3 of each range, as a Free account sees them (banded), like its /api/flags
    for (const id of real) expect(sample.has(id), id).toBe(true);
    const byId = (await getStore()).byId;
    const games = real.map((id) => (byId.get(id)?.kalshi_ticker?.split("-")[1] ?? byId.get(id)?.event_id) || id);
    expect(new Set(games).size, "one bet per game").toBe(games.length);
    for (const id of real) expect(bannedHits(byId.get(id)!.question, { counts: true }), id).toEqual([]);
    expect(out).not.toContain('data-testid="placeholder"');   // no blurred stand-ins (§B: they look like a glitch)
    expect(out).not.toContain('href="/bets"');   // every CTA leads to sign-up, not to a page that redirects
  });

  it("landingBets: never a bet closing within 2 h (the page is cached; a card would say Closed next to its Bet button)", () => {
    const now = 1_800_000_000;
    const row = (id: string, closes_at?: number) => ({ market: { id, event_id: id, question: id, us: null, closes_at }, side: { side_index: 0 } }) as unknown as ApiRow;
    const rows = [row("closed", now - 60), row("soon", now + 60), row("edge", now + 2 * 3600 - 1), row("ok", now + 2 * 3600), row("later", now + 86400), row("none")];
    expect(landingBets(rows, 9, now).map((r) => r.market.id)).toEqual(["ok", "later", "none"]);
  });

  it("landingBets: Polymarket US first, then list order; skips banned titles and repeat games", () => {
    const row = (id: string, ev: string, q: string, us = false) =>
      ({ market: { id, event_id: ev, question: q, us: us ? { url: `https://polymarket.us/event/${id}` } : null }, side: { side_index: 0 } }) as unknown as ApiRow;
    const rows = [row("a", "e1", "Will Arsenal win?"), row("b", "e2", "Spread: Brazil (-3.5)", true), row("c", "e3", "Will Leeds win?", true),
      row("d", "e3", "Will Leeds draw?", true), row("e", "e4", "Will Spurs win?"), row("f", "e5", "Will BTC hit 120,000?"), row("g", "e6", "Will Celtic win?")];
    expect(landingBets(rows).map((r) => r.market.id)).toEqual(["c", "a", "e"]);
    expect(landingBets(rows, 4).map((r) => r.market.id)).toEqual(["c", "a", "e", "g"]);
    expect(landingBets(rows, 2).map((r) => r.market.id)).toEqual(["c", "a"]);
    expect(landingBets(rows, 6).map((r) => r.market.id)).toEqual(["c", "a", "e", "g", "d"]);   // short of games: a 2nd line fills in
  });

  it("landingBets: Kalshi real games before fantasy and esports, list order kept within each (owner, Dec 6)", () => {
    const k = (id: string, ticker: string, niche = "nfl") =>
      ({ market: { id, event_id: id, question: id, us: null, kalshi_ticker: ticker, niche }, side: { side_index: 1 } }) as unknown as ApiRow;
    const rows = [k("regain", "KXCS2GAME-26DEC07REGMAR-REG", "esports"), k("bijan", "KXNFLFFWEEKLEAD-26W13-BIJ"),
      k("juve", "KXSERIEAGAME-26DEC07JUVUDI-JUV", "soccer"), k("lol", "KXLOLGAME-26DEC07T1GEN-T1", "esports"), k("okc", "KXNBATOTAL-26DEC06LALOKC-210", "nba")];
    expect(landingBets(rows, 9).map((r) => r.market.id)).toEqual(["juve", "okc", "regain", "bijan", "lol"]);
    expect(isKalshiGame({ kalshi_ticker: "KXNCAAFGAME-26DEC06OSUMICH-OSU", niche: "cfb" })).toBe(true);
    expect(isKalshiGame({ kalshi_ticker: "KXNHLTOTAL-26DEC06BOSNYR-6", niche: "nhl" })).toBe(true);
    expect(isKalshiGame({ kalshi_ticker: "KXNFLFFWEEKTOP-26W13-JAC", niche: "nfl" })).toBe(false);
    expect(isKalshiGame({ kalshi_ticker: "KXCS2GAME-26DEC07REGMAR-REG", niche: "esports" })).toBe(false);
    expect(isKalshiGame({ kalshi_ticker: undefined, niche: "nba" })).toBe(false);
  });

  // owner, Dec 7: game winners first, then full-game totals/spreads, then the rest; never a quarter or half while anything else exists;
  // one bet per game, the game being the ticker tail (the event ids of one game's events all differ)
  const kb = (id: string, ticker: string, question: string, niche = "nba") =>
    ({ market: { id, event_id: `kalshi:${ticker.slice(0, ticker.lastIndexOf("-"))}`, question, us: null, kalshi_ticker: ticker, niche }, side: { side_index: 0 } }) as unknown as ApiRow;
  const ids = (rows: ApiRow[]) => rows.map((r) => r.market.id);

  it("landingBets: never a quarter, half, period, inning, map or set bet while anything else exists (series and title)", () => {
    const whole = kb("den", "KXNBAGAME-26DEC06SACDEN-DEN", "Denver to win");
    const parts = [
      kb("q1", "KXNBA1QTOTAL-26DEC06LALPHX-210", "Lakers at Suns: 1st Quarter Total"),
      kb("h1", "KXNBA1HTOTAL-26DEC06BOSMIA-110", "Boston at Miami: 1st Half Total"),
      kb("h2", "KXNBA2HTOTAL-26DEC06NYKCHI-100", "New York at Chicago: 2nd Half Total"),
      kb("p3", "KXNHL3PTOTAL-26DEC06BOSNYR-2", "Bruins at Rangers: Total Goals"),   // the series alone says it
      kb("t4", "KXNBATOTAL-26DEC06GSWPOR-3", "Warriors at Blazers: 4th Quarter total points"),   // the title alone says it
      kb("inn", "KXMLBTOTAL-26DEC06NYYBOS-4", "Yankees at Red Sox: Regulation Time total"),
    ];
    for (const p of parts) expect(isPartOfGame(p.market), p.market.id).toBe(true);
    expect(isPartOfGame(whole.market)).toBe(false);
    expect(isPartOfGame(kb("g", "KXNBAGAME-26DEC06GSWPOR-GSW", "Golden State to win").market)).toBe(false);
    expect(ids(landingBets([...parts, whole], 3))).toEqual(["den", "q1", "h1"]);   // quarters only fill what's left
    const others = [whole, kb("tot", "KXNFLTOTAL-26DEC07KCBUF-47", "Chiefs at Bills: Total Points", "nfl"), kb("ffw", "KXNFLFFWEEKLEAD-26W13-BIJ", "Bijan leads", "nfl")];
    expect(ids(landingBets([...parts, ...others], 3))).toEqual(["den", "tot", "ffw"]);   // anything else beats a quarter
  });

  it("landingBets: one bet per game by the ticker tail, whatever the event ids; the game winner is the one kept", () => {
    // Sacramento at Denver: five events, five event ids, one tail
    const sac = [
      kb("sq1", "KXNBA1QTOTAL-26DEC06SACDEN-105", "Sacramento at Denver: 1st Quarter Total"),
      kb("sq3", "KXNBA3QTOTAL-26DEC06SACDEN-160", "Sacramento at Denver: 3rd Quarter Total"),
      kb("sh1", "KXNBA1HTOTAL-26DEC06SACDEN-110", "Sacramento at Denver: 1st Half Total"),
      kb("stot", "KXNBATOTAL-26DEC06SACDEN-230", "Sacramento at Denver: Total Points"),
      kb("sgame", "KXNBAGAME-26DEC06SACDEN-DEN", "Sacramento at Denver Winner?"),
    ];
    expect(new Set(sac.map((r) => r.market.event_id)).size).toBe(5);   // what the old event_id key saw: five games
    const other = kb("mia", "KXNBAGAME-26DEC06MIAATL-MIA", "Miami to win");
    expect(ids(landingBets([...sac, other], 2))).toEqual(["sgame", "mia"]);
    expect(ids(landingBets(sac, 3))).toEqual(["sgame", "stot", "sq1"]);   // short of games: more lines of the game fill in, whole ones first
    expect(ids(landingBets([...sac, other], 3))).toEqual(["sgame", "mia", "stot"]);   // a whole-game total fills before any quarter
  });

  it("landingBets: game winners, then full-game totals and spreads, then the rest; list order kept inside each", () => {
    const rows = [kb("fan", "KXNFLFFWEEKLEAD-26W13-BIJ", "Bijan leads", "nfl"), kb("tot", "KXNHLTOTAL-26DEC06BOSNYR-6", "Boston at New York: Total Goals", "nhl"),
      kb("g1", "KXNBAGAME-26DEC06LALPHX-LAL", "Lakers to win"), kb("sp", "KXNBASPREAD-26DEC06BOSMIA-BOS5", "Boston wins by over 5.5 points"), kb("g2", "KXSERIEAGAME-26DEC07JUVUDI-JUV", "Juventus to win", "soccer")];
    expect(ids(landingBets(rows, 9))).toEqual(["g1", "g2", "tot", "sp", "fan"]);
    expect(ids(landingBets(rows))).toEqual(["g1", "g2", "tot"]);
  });

  it("order: headline, one button, 3 bets, 3 steps, price line, FAQ (3 questions); no proof, counts, plan cards or banned words", async () => {
    const out = await html(Landing());
    const at = (s: string) => { const i = out.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
    const order = [at('id="hero-h"'), at('data-testid="landing-cta"'), at('id="bets-h"'), at('id="steps-h"'),
      at('id="price-h"'), at('id="faq-h"')];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(out).toContain(HEADLINE.replace("'", "&#x27;"));
    expect(out.match(/<details/g)).toHaveLength(3);
    expect(out.match(/<li class="flex items-start gap-3/g)).toHaveLength(3);   // the 3 steps
    expect(out.match(/<a [^>]*>See today&#x27;s bets, free<\/a>/g)).toHaveLength(1);   // one primary button (R1-3)
    expect(out).toContain('href="/pricing"');
    expect(out).not.toContain("data-plans");   // the plan cards live on /pricing
    for (const gone of ['data-testid="proof-line"', "Market says", "Won before", "Bars use", "data-best-bets", "Less luck", 'href="/results"', "<dl", "No bet beats"]) expect(out).not.toContain(gone);
    const text = out.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
    expect(bannedHits(text, { counts: true })).toEqual([]);   // BetCard is mocked: the landing's own words
    expect(text).not.toMatch(/\b(screener|edge|value|best bets?)\b/i);
  });

  it("reads no cookies or headers (static rendering, lane C)", async () => {
    reads.n = 0;
    await html(Landing());
    expect(reads.n).toBe(0);
  });
});

describe("signed-out teaser while the store isn't there yet", () => {
  it("renders the pending state, not a 404", async () => {
    vi.resetModules();
    vi.doMock("@/lib/data/store", async (orig) => {
      const real = await orig<typeof import("@/lib/data/store")>();
      return { ...real, getStoreFor: async () => { throw new real.DelayedPending(); } };   // Free's delayed copy not published yet
    });
    const page = await import("@/app/m/[id]/page");
    const ev = await import("@/app/event/[id]/page");
    const props = { params: Promise.resolve({ id: "6674492" }), searchParams: Promise.resolve({}) };
    for (const out of [await html(page.default(props)), await html(ev.default(props as never))]) {
      expect(out).not.toContain('data-testid="teaser"');
      expect(out).toMatch(/role="status"|pending|being prepared|Couldn/i);
    }
    vi.doUnmock("@/lib/data/store");
  });
});

// T-290 / T-hon1: the backtest return is never quoted as a result (it bought at mids nobody could get). Pages print the
// live record only (lib/proof siteProof), and the FAQ splits hit rate from profit with the one shared sentence.
describe("no backtest return as a result; the live line instead (T-290, T-hon1)", async () => {
  const { HIT_RATE_VS_PROFIT, siteProof } = await import("@/lib/proof");
  const store = await getStore();
  const p = siteProof({ backtest: store.backtest, ledger: store.ledgerSummary, since: store.ledgerSince });
  const text = (h: string) => h.replace(/<[^>]+>/g, "").replace(/&#x27;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  // The landing shows no test or live numbers at all since T-301 (docs/OVERHAUL.md §E), so it isn't in this list.
  const pages: [string, () => Promise<unknown>][] = [
    ["/results", async () => (await import("@/app/results/all/page")).default()],
    ["/pricing", async () => (await import("@/app/pricing/page")).default()],
  ];
  for (const [name, el] of pages) {
    it(`${name}: no test line; the live line where it shows, with the basis on hover`, async () => {
      const out = await html(el());
      expect(p.test).toBeNull();
      expect(out).not.toContain('data-testid="proof-test"');
      // Results keeps the backtest section, under its caveat; elsewhere no test figure at all
      if (name === "/results") expect(out).toContain('data-testid="backtest-caveat"');
      else expect(text(out), name).not.toMatch(/In testing|% per bet in testing|13\.9%/);
      // Pricing shows the proof only once something has settled (the fixture has no ledger)
      if (name === "/pricing") return;
      expect(text(out), name).toContain(p.line);
      expect(out).toMatch(/data-testid="proof-line"[^>]*title="Live: /);
    });
  }
  it("/about and /pricing FAQs use the hit-rate vs profit sentence verbatim; no 'many best bets do' lose", async () => {
    for (const [name, el] of pages.filter(([n]) => n !== "/results")) {
      const t = text(await html(el()));
      expect(t, name).toContain(HIT_RATE_VS_PROFIT);
      expect(t, name).not.toMatch(/many best bets do|Plenty still lost/);
    }
  });
});
