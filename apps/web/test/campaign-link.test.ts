// T-adm1: /j/<slug>. A live link counts the scan (once per few minutes per browser), remembers the link for the
// sign-up (first touch) and sends the visitor to sign up; an archived or unknown slug goes to / without error, and so
// does everything when the tables aren't there yet. Never touches the personal invite cookie.
import { afterEach, describe, expect, it, vi } from "vitest";

const live = new Set(["purdue", "marc"]);
const scans: string[] = [];
let broken = false;
let limited = false;

async function hit(path: string, { method = "GET", cookies = "", headers = {} as Record<string, string> } = {}) {
  vi.doMock("@/lib/auth/server", async (orig) => ({ ...(await orig<object>()), adminEnabled: () => true, supabaseAdmin: () => ({}) }));
  vi.doMock("@/lib/abuse", () => ({ rateLimit: async () => (limited ? new Response(null, { status: 429 }) : null), clientKey: () => "ip:x" }));
  vi.doMock("@/lib/campaigns/server", () => ({
    recordScan: async (_db: unknown, slug: string, count = true) => {
      if (broken) throw new Error("relation \"campaign_links\" does not exist");
      if (!live.has(slug)) return false;
      if (count) scans.push(slug);
      return true;
    },
  }));
  const { GET } = await import("@/app/j/[slug]/route");
  const slug = path.split("/").pop()!;
  const req = new Request(`https://kismet.test${path}`, { method, headers: { ...(cookies ? { cookie: cookies } : {}), ...headers } });
  return GET(req, { params: Promise.resolve({ slug }) });
}
const setCookies = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]);
const cookieAttrs = (res: Response, name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`)) ?? "";

afterEach(() => { vi.resetModules(); vi.doUnmock("@/lib/auth/server"); vi.doUnmock("@/lib/abuse"); vi.doUnmock("@/lib/campaigns/server"); scans.length = 0; broken = false; limited = false; });

describe("/j/<slug>", () => {
  it("a live link: counts the scan, sets the attribution and dedupe cookies, goes to sign-up", async () => {
    const res = await hit("/j/purdue");
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/");   // Dec 7: the front page (was /about, the Welcome screen); a live link still sets the campaign cookie
    expect(scans).toEqual(["purdue"]);
    expect(setCookies(res).sort()).toEqual(["me_campaign=purdue", "me_scan=purdue"]);
    expect(cookieAttrs(res, "me_campaign")).toMatch(/HttpOnly/i);
    expect(cookieAttrs(res, "me_campaign")).toMatch(/Max-Age=2592000/);
    expect(cookieAttrs(res, "me_scan")).toMatch(/Max-Age=(1[2-9]\d|[2-5]\d\d|600)\b/);
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
  });

  it("a refresh within a few minutes isn't counted again", async () => {
    const res = await hit("/j/purdue", { cookies: "me_scan=purdue; me_campaign=purdue" });
    expect(new URL(res.headers.get("location")!).pathname).toBe("/");   // Dec 7: the front page (was /about, the Welcome screen); a live link still sets the campaign cookie
    expect(scans).toEqual([]);
    expect(setCookies(res)).toEqual([]);
  });

  it("first touch: a second link counts its scan but doesn't take the attribution", async () => {
    const res = await hit("/j/marc", { cookies: "me_scan=purdue; me_campaign=purdue" });
    expect(scans).toEqual(["marc"]);
    expect(setCookies(res)).toEqual(["me_scan=marc"]);
  });

  it("leaves a personal invite cookie alone", async () => {
    const res = await hit("/j/purdue", { cookies: "me_invite=abcd2345" });
    expect(setCookies(res).some((c) => c.startsWith("me_invite"))).toBe(false);
    expect(scans).toEqual(["purdue"]);
  });

  it("archived or unknown slug, a malformed one, or no tables yet: straight to /, nothing set", async () => {
    for (const p of ["/j/old-link", "/j/NOPE", "/j/..%2Fadmin"]) {
      const res = await hit(p);
      expect(res.status, p).toBe(307);
      expect(new URL(res.headers.get("location")!).pathname, p).toBe("/");
      expect(setCookies(res), p).toEqual([]);
      vi.resetModules();
    }
    broken = true;
    const res = await hit("/j/purdue");
    expect(new URL(res.headers.get("location")!).pathname).toBe("/");
    expect(scans).toEqual([]);
  });

  it("HEAD requests and prefetches don't count or attribute", async () => {
    for (const r of [{ method: "HEAD" } as { method?: string; headers?: Record<string, string> }, { headers: { "next-router-prefetch": "1" } }, { headers: { "sec-purpose": "prefetch" } }, { headers: { purpose: "prefetch" } }]) {
      const res = await hit("/j/purdue", r);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/");   // Dec 7: the front page (was /about, the Welcome screen); a live link still sets the campaign cookie
      expect(setCookies(res)).toEqual([]);
      vi.resetModules();
    }
    expect(scans).toEqual([]);
  });

  it("over the rate limit: still goes to sign-up and keeps the attribution, but the scan isn't counted", async () => {
    limited = true;
    const res = await hit("/j/purdue");
    expect(new URL(res.headers.get("location")!).pathname).toBe("/");   // Dec 7: the front page (was /about, the Welcome screen); a live link still sets the campaign cookie
    expect(scans).toEqual([]);
    expect(setCookies(res)).toContain("me_campaign=purdue");
  });
});

describe("account wall", () => {
  it("/j/<slug> is reachable signed out", async () => {
    const { signedOutAccess } = await import("@/lib/auth/public-paths");
    expect(signedOutAccess("/j/purdue")).toBe("public");
  });
});
