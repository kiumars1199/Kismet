// Dec 26: every signed-in page load asks /api/me who is there. To confirm the session had not ended while it read the topics, it asked
// for everything again: the account, and the plan and the break too, which it then threw away. Now it asks only who is there.
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ plans: 0, whos: 0, still: { id: "u1" } as { id: string } | null, planWaits: null as null | Promise<void>, topicsFail: false, synced: [] as unknown[][], deleted: [] as string[], profileReads: 0 }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [{ name: "sb-abc-auth-token", value: "x" }], get: () => undefined, delete: (n: string) => void h.deleted.push(n), set: () => {} }) }));
vi.mock("@/lib/admin/core", () => ({ isAdminEmail: () => false }));
vi.mock("@/lib/auth/server", () => ({
  adminEnabled: () => true, authEnabled: () => true,
  getMe: async () => { throw new Error("asks for the plan on its own"); },
  meFor: async (user: unknown) => { h.plans++; await h.planWaits; return { user, tier: "pro" }; },
  getUser: async () => (h.whos++ === 0 ? { id: "u1", email: "a@example.com" } : h.still),   // first: who is it. After that: still them?
  supabaseServer: async () => ({ auth: { getUser: async () => ({ data: { user: null }, error: null }) } }),
  supabaseAdmin: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { h.profileReads++; if (h.topicsFail) throw new Error("no answer"); return { data: { favorite_topics: ["sports"], topics_off: false }, error: null }; } }) }) }) }),
}));
vi.mock("@/lib/repo/server", () => ({ syncTopicsCookie: async (...a: unknown[]) => void h.synced.push(a) }));
vi.mock("@/lib/billing/stripe", () => ({ billingMode: () => "api" }));
vi.mock("@/lib/config", () => ({ DEMO_MODE: false }));
vi.mock("@/lib/beta", () => ({ navFeatures: () => [] }));
const { GET } = await import("@/app/api/me/route");
beforeEach(() => Object.assign(h, { plans: 0, whos: 0, still: { id: "u1" }, synced: [], deleted: [], profileReads: 0, planWaits: null, topicsFail: false }));

it("signed in: the plan is read once, not twice; who is there is confirmed once; the topics hint is written", async () => {
  const r = await GET();
  expect(r.status).toBe(200);
  expect(await r.json()).toMatchObject({ user: { id: "u1" }, tier: "pro" });
  expect(h.plans).toBe(1);
  expect(h.whos).toBe(2);
  expect(h.profileReads).toBe(1);
  expect(h.synced).toEqual([["u1", { favorite_topics: ["sports"], topics_off: false }]]);
  expect(h.deleted).toEqual([]);
});
it("the topics are read while the plan is, not after it", async () => {
  let plan!: () => void;
  h.planWaits = new Promise((r) => { plan = r; });
  const answer = GET();
  await vi.waitFor(() => expect(h.profileReads).toBe(1));   // the plan has not come yet
  plan();
  expect((await answer).status).toBe(200);
  expect(h.synced).toHaveLength(1);
});
it("the topics can't be read: the plan is still answered, and the hint stays as it is", async () => {
  h.topicsFail = true;
  expect(await (await GET()).json()).toMatchObject({ user: { id: "u1" }, tier: "pro" });
  expect([h.synced, h.deleted]).toEqual([[], []]);
});
it("the session ended while the topics were read: the hint is not written, and is dropped, as before", async () => {
  h.still = null;
  expect((await GET()).status).toBe(200);
  expect(h.synced).toEqual([]);
  expect(h.deleted).toEqual(["me_topics"]);
});
it("another account signed in meanwhile on this browser: the same", async () => {
  h.still = { id: "u2" };
  await GET();
  expect(h.synced).toEqual([]);
  expect(h.deleted).toEqual(["me_topics"]);
});
