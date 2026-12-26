// Dec 26: the data export ("everything we hold", docs/14 §1) wrote `"subscription": null` when the plan could not be read: a file that
// says a paying customer has no plan on record. A failed read now means no file and "try again".
import { beforeEach, expect, it, vi } from "vitest";

type Read = { data: unknown; error: null | { message: string } };
const h = vi.hoisted(() => ({ profile: { data: null, error: null } as Read, plan: { data: null, error: null } as Read, account: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/repo/server", () => ({
  readAll: async () => ({ profile: {}, journal: [{ id: "1" }] }),
  withUser: (_req: Request, fn: (ctx: unknown) => Promise<Response>) => fn({
    userId: "u1",
    db: {
      auth: { getUser: async () => ({ data: { user: h.account ? { email: "a@example.com", created_at: "2026-12-01" } : null } }) },
      from: (t: string) => ({ select: () => ({ maybeSingle: async () => (t === "profiles" ? h.profile : h.plan) }) }),
    },
  }),
}));
const { GET } = await import("@/app/api/account/export/route");
const get = () => GET(new Request("http://t/api/account/export"));
beforeEach(() => {
  h.profile = { data: { accepted_terms_at: "2026-12-01T00:00:00Z" }, error: null };
  h.plan = { data: { tier: "pro", status: "active" }, error: null };
  h.account = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it.each(["profile", "plan"] as const)("the %s can't be read: no file, 'try again'", async (which) => {
  h[which] = { data: null, error: { message: "connection reset" } };
  const res = await get();
  expect(res.status).toBe(503);
  expect(res.headers.get("Content-Disposition")).toBeNull();
  expect(await res.json()).toEqual({ error: "Couldn't prepare your export. Try again." });
});
it("everything read: the file, with the plan in it, as before", async () => {
  const res = await get();
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="kismet-export-\d{4}-\d\d-\d\d\.json"$/);
  const body = await res.json();
  expect(body.subscription).toEqual({ tier: "pro", status: "active" });
  expect(body.account).toMatchObject({ id: "u1", email: "a@example.com", accepted_terms_at: "2026-12-01T00:00:00Z" });
  expect(body.journal).toHaveLength(1);
});
it("read, and there is no plan row (a Free account): the file says null, as before", async () => {
  h.plan = { data: null, error: null };
  expect((await (await get()).json()).subscription).toBeNull();
});
it("the account itself can't be read (no answer from the account service): no file without the email and sign-up date", async () => {
  h.account = false;
  const res = await get();
  expect(res.status).toBe(503);
  expect(res.headers.get("Content-Disposition")).toBeNull();
  expect(await res.json()).toEqual({ error: "Couldn't prepare your export. Try again." });
});
