// F12: morning digest. Rendered email (no cents, disclaimer, unsubscribe link and header, <= 5 bets), the run (opted-in
// users only, same bets for the same topics, once a day, nothing when no bets), the cron route and the opt-out.
// Resend is a fake send: nothing leaves the process.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DISCLAIMER } from "./templates";
import { digestEmail, MAX_DIGEST_BETS, type DigestBet } from "./digest-templates";
import { runDigest, topicsKey, type DigestDeps, type DigestUser } from "./digest";
import { digestBets } from "./digest-bets";
import { getStore, getStoreFor } from "@/lib/data/store";
import { freeSample } from "@/lib/data/respond";
import { bestBetsRows } from "@/lib/data/counts";
import type { Store } from "@/lib/data/store";
import { freeView } from "@/lib/data/gate";
import { betFigures } from "@/lib/betFigures";
import { sendEmail, unsubscribeToken, verifyUnsubscribe } from "./index";
import { GET as digestRun } from "@/app/api/digest/run/route";
import { POST as unsubPost } from "@/app/api/unsubscribe/route";

const bet = (i: number): DigestBet => ({ id: `m${i}`, title: `NFL · Game ${i} <b>`, outcome: i % 2 ? "Jaguars" : "Yes", ask: 0.66, fee: 0.02, win_prob: 0.79, side_index: 0, closes_at: 1795370400 });
const NOW = Date.parse("2026-11-23T12:07:00Z");
const UNSUB = "https://kismet.test/api/unsubscribe?t=abc.def";

beforeEach(() => { vi.stubEnv("UNSUBSCRIBE_SECRET", "test-secret"); vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://kismet.test"); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("digestEmail", () => {
  const e = digestEmail({ to: "a@example.test", bets: Array.from({ length: 9 }, (_, i) => bet(i)), unsubscribeUrl: UNSUB, now: NOW, timeZone: "UTC" });
  it("shows at most 5 bets", () => {
    expect(MAX_DIGEST_BETS).toBe(5);
    // each bet is one link to its own page, named (Dec 25: five links that all read "Open in Kismet" stood below the list)
    const links = [...e.html.matchAll(/<a href="[^"]*\/m\/(\w+)\?side=0"[\s\S]*?<\/a>/g)].map((m) => [m[1], /Game (\d)/.exec(m[0])?.[1]]);
    expect(links).toEqual([["m0", "0"], ["m1", "1"], ["m2", "2"], ["m3", "3"], ["m4", "4"]]);
    expect(e.text).not.toContain("Game 5");
  });
  it("uses multipliers and percentages, never cents or dollars-and-cents", () => {
    for (const s of [e.html, e.text, e.subject]) {
      expect(s).not.toMatch(/\d\s?¢|\$\d+\.\d{2}|cents/i);
    }
    expect(e.text).toContain("1.47x");   // 1 / (0.66 + 0.02): after the fee, never the bare price (1 / 0.66 = 1.52x)
    expect(e.text).not.toContain("1.52x");
    expect(e.text).toContain("79%");
  });
  it("carries the disclaimer, the unsubscribe link in body and header, and escapes titles", () => {
    expect(e.html).toContain(DISCLAIMER);
    expect(e.text).toContain(DISCLAIMER);
    expect(e.unsubscribeUrl).toBe(UNSUB);
    expect(e.html).toContain(UNSUB);
    expect(e.text).toContain(UNSUB);
    expect(e.html).not.toContain("<b>");
  });
  it("times are the member's own, with the zone named, never a countdown", () => {
    const at = (timeZone?: string) => digestEmail({ to: "a@example.test", bets: [{ ...bet(1), closes_at: NOW / 1000 + 3 * 3600, starts: true }], unsubscribeUrl: UNSUB, now: NOW, timeZone });
    expect(at("Asia/Beirut").text).toContain("starts Mon 5:07 PM GMT+2");
    expect(at("Asia/Beirut").html).toContain("starts Mon 5:07 PM GMT+2");
    expect(at("not/a zone").text).toContain("starts Mon 10:07 AM EST");
  });
  it("says \"in your topics\" only to someone who picked some", () => {
    const at = (topics?: boolean) => digestEmail({ to: "a@example.test", bets: [bet(1)], unsubscribeUrl: UNSUB, now: NOW, topics });
    expect(at(true).text).toContain("bets in your topics");
    expect(at(false).text).not.toContain("your topics");
    expect(at(false).html).not.toContain("your topics");
  });
  it("never says bet this / guarantees", () => {
    expect(e.html + e.text).not.toMatch(/guarantee|sure thing|can'?t lose|risk[- ]free|bet this|\bpick\b/i);
  });
});

const users: DigestUser[] = [
  { user_id: "u1", email: "one@example.test", topics: ["sports.nfl"], tier: "pro" },
  { user_id: "u2", email: "two@example.test", topics: ["sports.nfl"], tier: "premium" },
  { user_id: "u3", email: "three@example.test", topics: ["crypto.bitcoin"], tier: "pro" },
  { user_id: "u4", email: "four@example.test", topics: [], tier: "pro" },
];
function deps(over: Partial<DigestDeps> = {}) {
  const sent: { to: string; text: string }[] = [];
  const claimed = new Set<string>();
  const betsFor = vi.fn(async (topics: string[], _u: DigestUser) => (topics[0] === "crypto.bitcoin" ? [] : [bet(1), bet(2)]));
  const d: DigestDeps = {
    users: async () => users,
    who: async (p) => { const u = p as DigestUser; return { email: u.email, tier: u.tier }; },
    wait: async () => {},
    betsFor,
    claim: async (u, day) => (claimed.has(`${u}|${day}`) ? false : (claimed.add(`${u}|${day}`), true)),
    release: async (u, day) => void claimed.delete(`${u}|${day}`),
    send: async (m) => (sent.push({ to: m.to, text: m.text }), { sent: true }),
    unsubscribe: (u) => `https://kismet.test/api/unsubscribe?t=${u}`,
    timeZone: "UTC",
    ...over,
  };
  return { d, sent, betsFor };
}

describe("runDigest", () => {
  it("builds the bets once per topic set and sends the same bets to everyone with those topics", async () => {
    const { d, sent, betsFor } = deps();
    const r = await runDigest(d, NOW);
    expect(betsFor).toHaveBeenCalledTimes(3);   // nfl, bitcoin, (none)
    expect(sent.map((s) => s.to).sort()).toEqual(["four@example.test", "one@example.test", "two@example.test"]);   // a few at once: the order is not fixed
    const body = (t: string) => t.split("\n").filter((l) => !l.includes("api/unsubscribe")).join("\n");
    expect(body(sent[0]!.text)).toBe(body(sent[1]!.text));   // same bets; only the personal unsubscribe link differs
    expect(r).toEqual({ users: 4, sent: 3, skipped_no_bets: 1, skipped_paused: 0, failed: 0, left: 0 });
  });
  it("sends a user at most once a day, and retries after a failed send", async () => {
    const { d, sent } = deps();
    await runDigest(d, NOW);
    await runDigest(d, NOW);
    expect(sent).toHaveLength(3);
    let fail = true;
    const b = deps({ send: async (m) => { if (fail) throw new Error("boom"); b.sent.push({ to: m.to, text: m.text }); return { sent: true }; } });
    expect((await runDigest(b.d, NOW)).failed).toBe(3);
    fail = false;
    expect((await runDigest(b.d, NOW)).sent).toBe(3);
  });
  it("does not send when email is switched off (send returns sent: false) and releases the claim", async () => {
    const { d } = deps({ send: async () => ({ sent: false }) });
    expect((await runDigest(d, NOW)).sent).toBe(0);
    expect((await runDigest(d, NOW)).users).toBe(4);
  });
  it("skips a user whose pause is still running; sends again once it has ended", async () => {
    const paused = [
      { ...users[0]!, paused_until: new Date(NOW + 3_600_000).toISOString() },   // ends in an hour
      { ...users[1]!, paused_until: new Date(NOW - 3_600_000).toISOString() },   // ended an hour ago
      { ...users[3]!, paused_until: null },
    ];
    const { d, sent } = deps({ users: async () => paused });
    const r = await runDigest(d, NOW);
    expect(sent.map((s) => s.to).sort()).toEqual(["four@example.test", "two@example.test"]);
    expect(r).toMatchObject({ users: 3, sent: 2, skipped_paused: 1 });
  });
  it("Free users get their own list (asked per user); paid users share one per topic set", async () => {
    const two = [{ ...users[0]!, user_id: "f1", tier: "free" as const }, { ...users[0]!, user_id: "f2", email: "f2@example.test", tier: "free" as const }, users[1]!, { ...users[0]! }];
    const { d, betsFor } = deps({ users: async () => two });
    await runDigest(d, NOW);
    expect(betsFor.mock.calls.filter(([, u]) => u.tier === "free").map(([, u]) => u.user_id).sort()).toEqual(["f1", "f2"]);
    expect(betsFor.mock.calls.filter(([, u]) => u.tier !== "free")).toHaveLength(1);   // pro + premium + pro, same topics: built once
  });
  describe("many people, 60 seconds", () => {
    const crowd = (n: number): DigestUser[] => Array.from({ length: n }, (_, i) => ({ user_id: `p${i}`, email: `p${i}@example.test`, topics: ["sports.nfl"], tier: "pro" }));
    /** A clock that only moves when something is waited for: each lookup takes lookupMs, each send waits its turn. */
    const slow = (n: number, lookupMs: number) => {
      vi.useFakeTimers();
      const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
      const at: number[] = [];
      const made = deps({
        users: async () => crowd(n), wait: sleep,
        who: async (p) => { await sleep(lookupMs); return { email: (p as DigestUser).email, tier: "pro" }; },
        send: async (m) => { at.push(Date.now()); made.sent.push({ to: m.to, text: m.text }); return { sent: true }; },
      });
      const run = async (now: number) => { const r = runDigest(made.d, now); await vi.advanceTimersByTimeAsync(60_000); return r; };
      return { ...made, at, run };
    };
    afterEach(() => { vi.useRealTimers(); });

    it("emails go out from the first second, each person once, and never faster than Resend takes them", async () => {
      const { run, sent, at } = slow(100, 200);
      const t0 = Date.now();
      expect(await run(NOW)).toMatchObject({ users: 100, sent: 100, failed: 0, left: 0 });
      expect(new Set(sent.map((s) => s.to)).size).toBe(100);
      expect(at[0]! - t0).toBeLessThan(1_000);   // was: after all 100 lookups
      for (const t of at) expect(at.filter((x) => x >= t && x < t + 1_000).length).toBeLessThanOrEqual(7);
    });
    it("out of time: says how many are left, stops in time, and everyone is reached within a few days", async () => {
      const { run, sent, at } = slow(500, 1_000);
      const t0 = Date.now();
      const first = await run(NOW);
      expect(first.left).toBeGreaterThan(0);
      expect(first.sent + first.left).toBe(500);
      expect(at.at(-1)! - t0).toBeLessThan(50_000);
      for (let d = 1; d < 7; d++) await run(NOW + d * 86_400_000);
      expect(new Set(sent.map((s) => s.to)).size).toBe(500);
    });
    it("one person's failed lookup is counted, and the others still get theirs", async () => {
      const { d, sent } = deps({ who: async (p) => { if (p.user_id === "u1") throw new Error("read failed"); const u = p as DigestUser; return { email: u.email, tier: u.tier }; } });
      expect(await runDigest(d, NOW)).toMatchObject({ failed: 1, sent: 2 });
      expect(sent.map((s) => s.to).sort()).toEqual(["four@example.test", "two@example.test"]);
    });
  });
  it("topicsKey ignores order and duplicates", () => {
    expect(topicsKey(["b", "a", "a"])).toBe(topicsKey(["a", "b"]));
  });
});

describe("cron route and opt-out", () => {
  it("refuses a request without the cron secret", async () => {
    vi.stubEnv("CRON_SECRET", "s");
    expect((await digestRun(new Request("https://x.test/api/digest/run"))).status).toBe(401);
  });
  it("the cron reaches the route through the middleware: signed out + right secret runs, no secret is 401", async () => {
    vi.stubEnv("CRON_SECRET", "s");
    const { signedOutAccess } = await import("@/lib/auth/public-paths");
    expect(signedOutAccess("/api/digest/run")).toBe("public");   // the middleware lets the cron through (a bare 401 wall means nothing is ever sent)
    const ok = await digestRun(new Request("https://x.test/api/digest/run", { headers: { authorization: "Bearer s" } }));
    expect(ok.status).toBe(200);
    expect((await ok.json()).ran).toBe(false);   // reached the handler (no Supabase service role in this test)
    expect((await digestRun(new Request("https://x.test/api/digest/run", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
  });
  it("the digest unsubscribe token verifies as a digest token and the general one does not", () => {
    const t = unsubscribeToken("u1", undefined, "test-secret", NOW, "digest");
    expect(verifyUnsubscribe(t, "test-secret", NOW)).toMatchObject({ u: "u1", k: "digest" });
    expect(verifyUnsubscribe(unsubscribeToken("u1", undefined, "test-secret", NOW), "test-secret", NOW)?.k).toBeUndefined();
  });
  it("POST /api/unsubscribe with a digest token turns the digest off for that user only", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc");
    const calls: { url: string; method: string; body?: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body as string | undefined });
      return new Response("[]", { status: 200 });
    }));
    const t = unsubscribeToken("u1", undefined, "test-secret", Date.now(), "digest");
    const res = await unsubPost(new Request(`https://kismet.test/api/unsubscribe?t=${t}`, { method: "POST" }));
    expect(res.status).toBe(200);
    const patch = calls.find((c) => c.method === "PATCH")!;
    expect(patch.url).toContain("/rest/v1/profiles?user_id=eq.u1");
    expect(JSON.parse(patch.body!)).toEqual({ digest_opt_in: false });
    expect(calls.some((c) => c.url.includes("alert_rules"))).toBe(false);
    expect(typeof sendEmail).toBe("function");
  });
});

describe("digestBets: the same numbers and the same bets the site shows", () => {
  it("the payout is the site's after-the-fee text: 6674492 reads 1.45x, as on /m", async () => {
    const live = await getStore();
    const m = live.byId.get("6674492")!;
    const drawer = betFigures(m.best, { market: m }).pays;   // what /m/6674492 shows for the recommended side
    expect(drawer).toBe("1.45x");
    const bets = await digestBets({ live, free: live }, "premium", "u-paid", []);
    expect(bets.length).toBeGreaterThan(0);
    // 6674492 is not in the live top 5, so check every bet the digest does return against the site's own figure
    for (const b of bets) {
      const bm = live.byId.get(b.id)!;
      const side = bm.sides.find((x) => x.side_index === b.side_index)!;
      expect(b.pays, b.id).toBe(betFigures(side, { market: bm }).pays);
    }
    for (const b of bets) expect(b.pays, b.id).toMatch(/^\d+(\.\d+)?x$/);
    // a bet built from that market renders the same text in the email
    const e = digestEmail({ to: "a@example.test", bets: [{ id: m.id, title: "T", outcome: m.best.outcome, ask: m.best.ask, fee: m.best.fee ?? null, pays: drawer, win_prob: m.best.win_prob, side_index: m.best.side_index as 0 | 1, closes_at: m.closes_at }], unsubscribeUrl: UNSUB, now: NOW, timeZone: "UTC" });
    expect(e.text).toContain("pays 1.45x");
    expect(e.text).not.toContain(`pays ${(1 / m.best.ask).toFixed(2)}x`);   // not the bare price
  });
  it("a Free digest holds only ids from that user's Free sample for the day; paid users get the live top bets", async () => {
    const live = await getStore();
    const free = await getStoreFor("free");
    const sample = freeSample(freeView(free), "u:free-user-1");
    const bets = await digestBets({ live, free }, "free", "free-user-1", []);
    expect(bets.length).toBeGreaterThan(0);
    for (const b of bets) expect(sample.has(b.id), b.id).toBe(true);
    const other = await digestBets({ live, free }, "free", "free-user-2", []);
    for (const b of other) expect(freeSample(freeView(free), "u:free-user-2").has(b.id)).toBe(true);
    const paid = await digestBets({ live, free }, "pro", "paid-user", []);
    expect(paid.length).toBe(5);
    expect(paid.some((b) => !sample.has(b.id))).toBe(true);   // the live top 5 is not limited to the Free sample
  });
  it("the Free bets are the top of Free's allowance (3 per payout range), never more than 5, each once", async () => {
    const live = await getStore();
    const free = await getStoreFor("free");
    const sample = freeSample(freeView(free), "u:free-user-1");
    const bets = await digestBets({ live, free }, "free", "free-user-1", []);
    expect(sample.size).toBeGreaterThan(0);
    expect(bets.length).toBeGreaterThan(0);
    expect(bets.length).toBeLessThanOrEqual(Math.min(MAX_DIGEST_BETS, sample.size));
    expect(new Set(bets.map((b) => b.id)).size).toBe(bets.length);
  });
  // Fixtures that make the two digest rules observable. page_size counts game groups, so the 5-bet cap shows only when each
  // game holds one bet; and Free must read its own (delayed) store, so the two stores must hold different bets.
  async function fixtures() {
    const live = await getStore();
    const all = bestBetsRows(live);
    const perEvent = new Map<string, number>();
    for (const r of all) perEvent.set(r.market.event_id, (perEvent.get(r.market.event_id) ?? 0) + 1);
    const singles = new Set(all.filter((r) => perEvent.get(r.market.event_id) === 1).map((r) => r.market.id));
    const only = (st: Store, ids: Set<string>): Store => ({ ...st, markets: st.markets.filter((m) => ids.has(m.id)), flags: st.flags.filter((m) => ids.has(m.id)) });
    return { live, all, singles, onlySingles: only(live, singles) };
  }
  it("a paid digest holds exactly 5 bets when more than 5 are eligible, even when every game has one bet", async () => {
    const { onlySingles, singles } = await fixtures();
    expect(singles.size).toBeGreaterThan(MAX_DIGEST_BETS);   // the fixture really has more than 5 eligible bets, one per game
    const bets = await digestBets({ live: onlySingles, free: onlySingles }, "pro", "paid-user", []);
    expect(bets).toHaveLength(MAX_DIGEST_BETS);
    expect(new Set(bets.map((b) => b.id)).size).toBe(MAX_DIGEST_BETS);
    for (const b of bets) expect(singles.has(b.id), b.id).toBe(true);
  });
  it("Free reads the Free store's daily sample, not the live store: the two hold different bets and the digest follows the sample", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    try {
      const { live, all, singles, onlySingles } = await fixtures();
      expect(all.some((r) => !singles.has(r.market.id))).toBe(true);   // live holds bets the Free store does not
      const sample = freeSample(freeView(onlySingles), "u:free-user-1");
      const bets = await digestBets({ live, free: onlySingles }, "free", "free-user-1", []);
      expect(bets.length).toBeGreaterThan(0);
      expect(bets.length).toBeLessThanOrEqual(MAX_DIGEST_BETS);
      for (const b of bets) {
        expect(singles.has(b.id), `${b.id} is only in the live store`).toBe(true);
        expect(sample.has(b.id), b.id).toBe(true);
      }
      // and a paid digest of the same two stores is the live one, so the two plans really read different stores
      const paid = await digestBets({ live, free: onlySingles }, "pro", "paid-user", []);
      expect(paid.some((b) => !singles.has(b.id))).toBe(true);
    } finally { vi.useRealTimers(); }
  });
  it("the empty case: a topic with no bets gives no bets, for Free and paid, so no email is sent", async () => {
    const live = await getStore();
    const free = await getStoreFor("free");
    const none = ["sports.no-such-topic"];
    expect(await digestBets({ live, free }, "pro", "paid-user", none)).toEqual([]);
    expect(await digestBets({ live, free }, "free", "free-user-1", none)).toEqual([]);
  });
});
