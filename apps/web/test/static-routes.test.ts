// T-295: signed-out pages are prerendered (static + ISR); middleware.ts sends signed-in and demo visitors elsewhere
// (lib/static-routes.ts), picks the CSP each kind of response can carry, and /api/revalidate refreshes them.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeFor, SIGNED_IN_PREFIX, SIGNED_OUT_TWINS, STATIC_PAGES, TWINNED } from "@/lib/static-routes";

const q = (s = "") => new URLSearchParams(s);
const ctx = (p: string, o: Partial<Parameters<typeof routeFor>[0]> = {}) =>
  routeFor({ path: p, search: q(), demo: false, auth: true, signedIn: false, ...o });

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@supabase/ssr");
  vi.doUnmock("@/lib/maintenance");
  vi.doUnmock("@/lib/config");
  vi.doUnmock("next/cache");
  vi.unstubAllEnvs();
});

describe("routeFor", () => {
  it("signed out: every static page is the prerendered one, whatever the query on /", () => {
    for (const p of STATIC_PAGES) expect(ctx(p), p).toEqual({ rewrite: null, prerendered: true });
    expect(ctx("/", { search: q("utm_source=x&cat=sports") })).toEqual({ rewrite: null, prerendered: true });
  });

  // Jan 1: the legal pages and Contact stayed prerendered for members, so a member who opened one directly saw the signed-out header
  // ("Log in · Sign up") and the sales bar until the browser learned who they were. Every static page but / has a twin now.
  it("signed in: / is Best bets, every other static page goes to its dynamic twin (the member's own header, tabs and footer)", () => {
    expect(ctx("/", { signedIn: true })).toEqual({ rewrite: "/signed-in/best", prerendered: false });
    for (const p of TWINNED) expect(ctx(p, { signedIn: true })).toEqual({ rewrite: SIGNED_IN_PREFIX + p, prerendered: false });
    expect([...TWINNED].sort()).toEqual(STATIC_PAGES.filter((p) => p !== "/").sort());
    expect(ctx("/terms", { signedIn: true })).toEqual({ rewrite: "/signed-in/terms", prerendered: false });
    expect(ctx("/terms")).toEqual({ rewrite: null, prerendered: true });   // signed out: the ready-made page, as before
  });

  it("demo: / is Best bets; the other pages are prerendered for the demo user", () => {
    expect(ctx("/", { demo: true })).toEqual({ rewrite: "/signed-in/best", prerendered: false });
    expect(ctx("/pricing", { demo: true, signedIn: true })).toEqual({ rewrite: null, prerendered: true });
  });

  it("no accounts configured: a product query on / is the Free Best bets, as before", () => {
    expect(ctx("/", { auth: false, search: q("t=1") })).toEqual({ rewrite: "/signed-in/best", prerendered: false });
    expect(ctx("/", { auth: false, search: q("utm_source=x") })).toEqual({ rewrite: null, prerendered: true });
  });

  it("the plain /signup, /login and /check are ready-made for a signed-out visitor; ?next=, an error, a session or no accounts: per request", () => {
    for (const p of SIGNED_OUT_TWINS) {
      const live = { rewrite: null, prerendered: false };
      expect(ctx(p)).toEqual({ rewrite: `/signed-out${p}`, prerendered: true });
      expect(ctx(p, { search: q("utm_source=x") }).prerendered).toBe(true);
      expect(ctx(p, { search: q("next=/markets") })).toEqual(live);
      expect(ctx(p, { search: q("error=link") })).toEqual(live);
      expect(ctx(p, { signedIn: true })).toEqual(live);
      expect(ctx(p, { demo: true })).toEqual(live);
      expect(ctx(p, { auth: false })).toEqual(live);
    }
  });

  it("other pages pass through", () => {
    for (const p of ["/bets", "/m/1", "/pricing/x", "/account"]) expect(ctx(p, { signedIn: true })).toEqual({ rewrite: null, prerendered: false });
  });
});

describe("page files", () => {
  const src = (route: string) => readFileSync(path.resolve(import.meta.dirname, "../app", `.${route === "/" ? "" : route}`, "page.tsx"), "utf8");
  it("every STATIC_PAGES page is force-static with a 300 s revalidate; every twin is force-dynamic", () => {
    for (const p of STATIC_PAGES) {
      expect(src(p), p).toMatch(/export const dynamic = "force-static"/);
      expect(src(p), p).toMatch(p === "/" ? /export const revalidate = 60;/ : /export const revalidate = 300;/);
    }
    for (const p of TWINNED) {
      const twin = src(SIGNED_IN_PREFIX + p);
      expect(twin).toMatch(/export const dynamic = "force-dynamic"/);
      expect(twin).toContain(`from "${"../".repeat(p.split("/").length)}${p.slice(1)}/page"`);
    }
  });
});

describe("legal pages and Contact, signed in", () => {
  it("each has its own loading screen: a column of text under the page's real title, not the list of cards", () => {
    for (const p of ["/terms", "/privacy", "/refunds", "/disclaimer", "/contact"]) {
      const loading = readFileSync(path.resolve(import.meta.dirname, "../app/signed-in", `.${p}`, "loading.tsx"), "utf8");
      const title = /<LegalSkeleton title="([^"]+)"/.exec(loading)?.[1];
      expect(title, p).toBeTruthy();
      const page = readFileSync(path.resolve(import.meta.dirname, "../app", `.${p}`, "page.tsx"), "utf8");
      expect(page.includes(`title="${title}"`) || new RegExp(`<h1[^>]*>${title}`).test(page), `${p}: "${title}" is the page's own heading`).toBe(true);
    }
  });
});

describe("ready-made /signup, /login and /check", () => {
  it("are force-static twins that never read the address", () => {
    for (const p of SIGNED_OUT_TWINS) {
      const s = readFileSync(path.resolve(import.meta.dirname, "../app/signed-out", `.${p}`, "page.tsx"), "utf8");
      expect(s).toMatch(/export const dynamic = "force-static"/);
      expect(s).toMatch(/export const revalidate = 300;/);
      expect(s).toContain("searchParams={Promise.resolve({})}");
    }
  });
});

const USER = { id: "u1", email: "a@example.com", email_confirmed_at: "x" };
async function mw(url: string, { user = null as typeof USER | null, demo = false } = {}) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://sb.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.doMock("@/lib/config", async (orig) => ({ ...(await orig<object>()), DEMO_MODE: demo }));
  vi.doMock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: {
    getUser: async () => ({ data: { user } }), getSession: async () => ({ data: { session: null } }),
    mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal1" } }) },
  } }) }));
  vi.doMock("@/lib/maintenance", () => ({ maintenanceOn: async () => false }));
  const { NextRequest } = await import("next/server");
  const { middleware } = await import("@/middleware");
  return middleware(new NextRequest(url));
}
const rewrite = (r: Response) => r.headers.get("x-middleware-rewrite") && new URL(r.headers.get("x-middleware-rewrite")!).pathname;
const scriptSrc = (r: Response) => r.headers.get("content-security-policy")!.split("; ").find((d) => d.startsWith("script-src "))!;

describe("middleware.ts", () => {
  it("signed out /: the prerendered landing with the static CSP (no nonce, no 'strict-dynamic')", async () => {
    const r = await mw("http://t/");
    expect(r.status).toBe(200);
    expect(rewrite(r)).toBeFalsy();
    expect(scriptSrc(r)).not.toMatch(/nonce-|strict-dynamic/);
    expect(scriptSrc(r)).toContain("'unsafe-inline'");
    expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });

  it("signed out, plain /signup: its ready-made twin; with ?next= the live page keeps its nonce; the twin itself is a 404", async () => {
    const r = await mw("http://t/signup");
    expect(rewrite(r)).toBe("/signed-out/signup");
    expect(scriptSrc(r)).not.toMatch(/nonce-/);
    vi.resetModules();
    const n = await mw("http://t/signup?next=%2Fmarkets");
    expect(rewrite(n)).toBeFalsy();
    expect(scriptSrc(n)).toMatch(/nonce-/);
    vi.resetModules();
    expect((await mw("http://t/signed-out/signup")).status).toBe(404);
  });

  it("signed in: / → Best bets (/signed-in/best) and /pricing → its twin, both with a nonce", async () => {
    for (const [from, to] of [["/", "/signed-in/best"], ["/pricing", "/signed-in/pricing"], ["/results", "/signed-in/results"], ["/results/all", "/signed-in/results/all"], ["/refunds", "/signed-in/refunds"], ["/contact", "/signed-in/contact"]]) {
      vi.resetModules();
      const r = await mw(`http://t${from}`, { user: USER });
      expect(rewrite(r), from).toBe(to);
      expect(scriptSrc(r)).toMatch(/'nonce-[^']+' 'strict-dynamic'/);
      expect(scriptSrc(r)).not.toContain("'unsafe-inline'");
    }
  });

  it("dynamic pages keep the nonce CSP; a direct request for a twin is a 404", async () => {
    const r = await mw("http://t/bets", { user: USER });
    expect(scriptSrc(r)).toMatch(/nonce-/);
    vi.resetModules();
    expect((await mw("http://t/signed-in/pricing", { user: USER })).status).toBe(404);
  });

  it("UI v2: /bets?<bet params> goes to /?<same params>; /bets with only campaign tags stays My bets", async () => {
    const r = await mw("http://t/bets?m=1&side=0", { user: USER });
    expect(r.status).toBe(308);
    expect(new URL(r.headers.get("location")!).pathname + new URL(r.headers.get("location")!).search).toBe("/?m=1&side=0");
    for (const url of ["http://t/bets?utm_source=x", "http://t/bets?utm_source=x&fbclid=y", "http://t/bets"]) {
      vi.resetModules();
      const s = await mw(url, { user: USER });   // what /journal?utm_source=x lands on after next.config's /journal → /bets
      expect(s.status, url).toBe(200);
      expect(s.headers.get("location"), url).toBeNull();
    }
  });

  it("demo: / → Best bets (/signed-in/best)", async () => {
    expect(rewrite(await mw("http://t/", { demo: true }))).toBe("/signed-in/best");
  });
});

describe("POST /api/revalidate", () => {
  const later: (() => unknown)[] = [];   // after(): run once the answer is out
  beforeEach(() => { later.length = 0; vi.doMock("next/server", async (orig) => ({ ...(await orig<object>()), after: (f: () => unknown) => void later.push(f) })); });
  afterEach(() => { vi.doUnmock("next/server"); });
  // Dec 23: the pages were dropped first and rebuilt while a visitor waited (10.7 s)
  it("gets the new scan ready before it drops the pages, and still drops them when that fails", async () => {
    const order: string[] = [];
    vi.doMock("next/cache", () => ({ revalidatePath: (p: string) => { if (p === "/results") order.push("drop"); } }));
    let fail = false;
    vi.doMock("@/lib/data/warm", () => ({ warmLanding: async () => { await new Promise((r) => setTimeout(r, 20)); order.push("warm"); return !fail; }, warmLists: async () => { order.push("lists"); return 6; } }));
    vi.stubEnv("REVALIDATE_SECRET", "r3v");
    const { POST } = await import("@/app/api/revalidate/route");
    expect((await (await POST(post("Bearer r3v"))).json()).warmed).toBe(true);
    fail = true;
    expect((await (await POST(post("Bearer r3v"))).json()).warmed).toBe(false);
    expect(order).toEqual(["warm", "drop", "warm", "drop"]);
    await later[0]!();
    expect(order.at(-1)).toBe("lists");   // the lists people open on, after the uploader has its answer
    vi.doUnmock("@/lib/data/warm");
  });

  it("warmLanding loads the landing's data, gives up at its limit, and never throws", async () => {
    vi.stubEnv("KALSHI_DATA_PERMISSION", "true");
    vi.stubEnv("DATA_CLOCK", "scan");
    const { warmLanding } = await import("@/lib/data/warm");
    expect(await warmLanding()).toBe(true);
    vi.resetModules();
    vi.doMock("@/lib/data/top", () => ({ topOrStore: () => new Promise(() => {}) }));
    expect(await (await import("@/lib/data/warm")).warmLanding(30)).toBe(false);
    vi.resetModules();
    vi.doMock("@/lib/data/top", () => ({ topOrStore: async () => { throw new Error("down"); } }));
    expect(await (await import("@/lib/data/warm")).warmLanding()).toBe(false);
    vi.doUnmock("@/lib/data/top");
  });

  const post = (auth?: string) => new Request("http://t/api/revalidate", { method: "POST", headers: { "user-agent": "python-requests/2.32", ...(auth ? { authorization: auth } : {}) } });

  it("401 without the secret (and when none is configured); 200 drops every static page but the landing, so no visitor waits for its rebuild (16.6 s, Dec 23)", async () => {
    const revalidatePath = vi.fn();
    vi.doMock("next/cache", () => ({ revalidatePath }));
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("REVALIDATE_SECRET", "");
    let { POST } = await import("@/app/api/revalidate/route");
    expect((await POST(post("Bearer "))).status).toBe(401);
    vi.resetModules();
    vi.stubEnv("REVALIDATE_SECRET", "r3v");
    ({ POST } = await import("@/app/api/revalidate/route"));
    expect((await POST(post())).status).toBe(401);
    expect((await POST(post("Bearer nope"))).status).toBe(401);
    expect(revalidatePath).not.toHaveBeenCalled();
    const ok = await POST(post("Bearer r3v"));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("no-store");
    expect(revalidatePath.mock.calls.map((c) => c[0])).toEqual(STATIC_PAGES.filter((p) => p !== "/"));
  });

  it("falls back to CRON_SECRET", async () => {
    vi.doMock("next/cache", () => ({ revalidatePath: () => {} }));
    vi.stubEnv("REVALIDATE_SECRET", "");
    vi.stubEnv("CRON_SECRET", "cr0n");
    const { POST } = await import("@/app/api/revalidate/route");
    expect((await POST(post("Bearer cr0n"))).status).toBe(200);
  });

  it("is outside the middleware matcher (no session, no account wall), like the Stripe webhook", async () => {
    const { config } = await import("@/middleware");
    expect(config.matcher[0]).toContain("api/revalidate");
  });
});
