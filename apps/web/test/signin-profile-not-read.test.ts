// Dec 26: every sign-in reads the profile first (Terms accepted? setup done?). A failed read was taken as "a brand-new account": someone
// coming back went through setup again, was counted and welcomed as a new sign-up, and had the day they accepted the Terms overwritten.
import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";

const h = vi.hoisted(() => ({ reads: [] as { data: unknown; error: null | { message: string }; status?: number }[], asked: 0, signedOut: 0, termsSaved: [] as string[], firstSignIns: 0, invites: 0, campaigns: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/core", () => ({ isAdminEmail: () => false }));
vi.mock("@/lib/auth/server", () => ({
  adminEnabled: () => true,
  supabaseAdmin: () => ({ from: () => ({
    update: (v: { accepted_terms_at: string }) => ({ eq: async () => { h.termsSaved.push(v.accepted_terms_at); return { error: null }; } }),
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
  }) }),
}));
vi.mock("@/lib/invites/signin", () => ({ recordInviteFromCookie: async () => { h.invites++; }, settleInvitesOnSignIn: async () => {} }));
vi.mock("@/lib/campaigns/signin", () => ({ recordCampaignFromCookie: async () => { h.campaigns++; } }));
vi.mock("@/lib/email/lifecycle", () => ({ onFirstSignIn: async () => { h.firstSignIns++; } }));
vi.mock("@/lib/config", () => ({ DEMO_MODE: false }));
vi.mock("@/lib/repo/server", () => ({ syncTopicsCookie: async () => {} }));
vi.mock("@/lib/settings", () => ({ getSettings: async () => ({ signups_open: true }) }));
const { finishSignIn } = await import("@/lib/auth/finish");

type Read = { data: unknown; error: null | { message: string }; status?: number };
const supabase = {
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { h.asked++; return h.reads.length > 1 ? h.reads.shift()! : h.reads[0]!; } }) }) }),
  auth: { signOut: async () => { h.signedOut++; return { error: null }; } },
} as unknown as SupabaseClient;
const user = { id: "u1", email: "back@example.com", created_at: "2026-11-01T00:00:00Z", email_confirmed_at: "2026-11-01T00:00:00Z" } as User;
const BACK = { data: { accepted_terms_at: "2026-11-01T00:00:00Z", onboarded_at: "2026-11-01T00:05:00Z" }, error: null };
const FAILED = { data: null, error: { message: "connection reset" } };
const tickedNow = async () => "2026-12-26T00:00:00Z";
beforeEach(() => { h.reads = [BACK]; h.asked = 0; h.signedOut = 0; h.termsSaved = []; h.firstSignIns = 0; h.invites = 0; h.campaigns = 0; vi.spyOn(console, "error").mockImplementation(() => {}); });

it("the profile can't be read, twice: nobody is treated as new, and Log in says to try again", async () => {
  h.reads = [FAILED];
  expect(await finishSignIn(supabase, user, "/bets", tickedNow)).toBe("/login?error=unavailable&next=%2Fbets");
  expect(h.asked).toBe(2);
  expect(h.signedOut).toBe(1);
  expect(h.termsSaved, "the day the Terms were accepted is not overwritten").toEqual([]);
  expect([h.firstSignIns, h.invites, h.campaigns], "not counted or welcomed as a new sign-up").toEqual([0, 0, 0]);
});
it("the read fails once and then answers: someone coming back goes straight to their page", async () => {
  h.reads = [FAILED, BACK];
  expect(await finishSignIn(supabase, user, "/bets", tickedNow)).toBe("/bets");
  expect(h.signedOut).toBe(0);
  expect(h.termsSaved).toEqual([]);
  expect(h.firstSignIns).toBe(0);
});
it("a read that works is asked once, and behaves as before", async () => {
  expect(await finishSignIn(supabase, user, "/account", tickedNow)).toBe("/account");
  expect(h.asked).toBe(1);
});
it("a really new account (the read works, nothing accepted yet) is still set up as before", async () => {
  h.reads = [{ data: { accepted_terms_at: null, onboarded_at: null }, error: null }];
  expect(await finishSignIn(supabase, user, "/", tickedNow)).toBe("/onboarding?next=%2F");
  expect(h.termsSaved).toEqual(["2026-12-26T00:00:00Z"]);
  expect([h.firstSignIns, h.invites, h.campaigns]).toEqual([1, 1, 1]);
});

// The database client repeats a read by itself (3 more times over 7 s) when it got no answer or "not ready": lib/db-retried.ts.
it.each([0, 503, 520])("a failure the database client already repeated (status %i) is not asked again: half the wait, same answer", async (status) => {
  h.reads = [{ ...FAILED, status } as Read, BACK];
  expect(await finishSignIn(supabase, user, "/bets", tickedNow)).toBe("/login?error=unavailable&next=%2Fbets");
  expect(h.asked).toBe(1);
  expect(h.termsSaved).toEqual([]);
});
it.each([500, 502, 504])("a failure it did not repeat (status %i) is asked once more, as before", async (status) => {
  h.reads = [{ ...FAILED, status } as Read, BACK];
  expect(await finishSignIn(supabase, user, "/bets", tickedNow)).toBe("/bets");
  expect(h.asked).toBe(2);
});
