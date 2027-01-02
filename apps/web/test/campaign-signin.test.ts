// T-adm1: the first sign-in attributes the new account to the campaign link it came through (cookie me_campaign),
// next to the personal invite (me_invite). With both cookies, both are credited; each hook clears only its own cookie.
// Neither can block sign-in: a missing table or a down database is logged and sign-in finishes.
import { afterEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const deleted: string[] = [];
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined), delete: (n: string) => { deleted.push(n); jar.delete(n); } }),
  headers: async () => new Headers(),
}));
afterEach(() => { jar.clear(); deleted.length = 0; vi.resetModules(); vi.doUnmock("@/lib/campaigns/server"); vi.doUnmock("@/lib/auth/server"); vi.doUnmock("@/lib/invites/server"); });

const user = { id: "u-new", email: "new@example.com", email_confirmed_at: "2026-12-01T00:00:00Z", created_at: "2026-12-01T00:00:00Z" } as never;

async function hooks({ attribute = async () => "attributed" as string, enabled = true } = {}) {
  const attributed: [string, string][] = [];
  const invited: string[] = [];
  vi.doMock("@/lib/auth/server", async (orig) => ({ ...(await orig<object>()), adminEnabled: () => enabled, supabaseAdmin: () => ({}) }));
  vi.doMock("@/lib/campaigns/server", () => ({ attributeSignup: async (_db: unknown, id: string, slug: string) => { attributed.push([id, slug]); return attribute(); } }));
  vi.doMock("@/lib/invites/server", () => ({ recordSignup: async (_db: unknown, a: { code: string }) => { invited.push(a.code); return { status: "verified" }; }, settleInvites: async () => {} }));
  const campaign = await import("@/lib/campaigns/signin");
  const invite = await import("@/lib/invites/signin");
  return { campaign, invite, attributed, invited };
}

describe("recordCampaignFromCookie", () => {
  it("both cookies: the invite credits the inviter and the campaign gets the sign-up", async () => {
    jar.set("me_invite", "abcd2345").set("me_campaign", "purdue");
    const { campaign, invite, attributed, invited } = await hooks();
    await invite.recordInviteFromCookie(user);
    await campaign.recordCampaignFromCookie(user);
    expect(invited).toEqual(["abcd2345"]);
    expect(attributed).toEqual([["u-new", "purdue"]]);
    expect(deleted.sort()).toEqual(["me_campaign", "me_invite"]);
  });

  it("the campaign hook never reads or clears the invite cookie", async () => {
    jar.set("me_invite", "abcd2345").set("me_campaign", "purdue");
    const { campaign } = await hooks();
    await campaign.recordCampaignFromCookie(user);
    expect(jar.get("me_invite")).toBe("abcd2345");
    expect(deleted).toEqual(["me_campaign"]);
  });

  it("no cookie or a junk one: nothing is attributed", async () => {
    const { campaign, attributed } = await hooks();
    await campaign.recordCampaignFromCookie(user);
    jar.set("me_campaign", "../../admin");
    await campaign.recordCampaignFromCookie(user);
    expect(attributed).toEqual([]);
  });

  it("a database error is swallowed: sign-in goes on", async () => {
    jar.set("me_campaign", "purdue");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { campaign } = await hooks({ attribute: async () => { throw new Error("relation \"campaign_signups\" does not exist"); } });
    await expect(campaign.recordCampaignFromCookie(user)).resolves.toBeUndefined();
    expect(jar.get("me_campaign")).toBe("purdue");
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("no service role configured: no-op", async () => {
    jar.set("me_campaign", "purdue");
    const { campaign, attributed } = await hooks({ enabled: false });
    await campaign.recordCampaignFromCookie(user);
    expect(attributed).toEqual([]);
  });
});

describe("finishSignIn wiring", () => {
  it("runs the campaign hook on the first sign-in only, after the invite hook", async () => {
    const src = (await import("node:fs")).readFileSync(new URL("../lib/auth/finish.ts", import.meta.url), "utf8");
    const firstBlock = src.slice(src.indexOf("if (!profile?.accepted_terms_at) {\n    const at"), src.indexOf("await settleInvitesOnSignIn"));
    expect(firstBlock).toMatch(/await recordInviteFromCookie\(user\);[\s\S]*await recordCampaignFromCookie\(user\);/);
    expect(src.match(/recordCampaignFromCookie\(/g)).toHaveLength(1);
  });
});
