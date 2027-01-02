// Dec 26: the guard in front of every save and load of a person's own things (bets, My list, settings, deleting the account) took no
// answer from the account service as "signed out". The page then said "You're signed out, so that wasn't saved", or opened Log in, to
// someone who was signed in. It asks once more now, and still no answer is "try again" (503), never "Sign in first" (401).
import { beforeEach, expect, it, vi } from "vitest";

type Answer = { data: { user: null | { id: string; email?: string } }; error: null | { name: string; status?: number } };
const h = vi.hoisted(() => ({ answers: [] as Answer[], asked: 0, deleted: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => {} }));
vi.mock("@/lib/auth/server", async (orig) => ({
  ...(await orig<object>()),
  authEnabled: () => true, sameOrigin: () => true,
  supabaseServer: async () => ({ auth: {
    getUser: async () => { h.asked++; return h.answers.length > 1 ? h.answers.shift()! : h.answers[0]!; },
    getSession: async () => ({ data: { session: null } }),
    signOut: async () => ({ error: null }),
  } }),
}));
vi.mock("@/lib/auth/delete", () => ({ deleteAccount: async (id: string) => { h.deleted.push(id); return { ok: true }; } }));
const { withUser } = await import("@/lib/repo/server");
const { DELETE } = await import("@/app/api/account/route");

const USER: Answer = { data: { user: { id: "u1", email: "Me@Example.com" } }, error: null };
const none = (name: string, status?: number): Answer => ({ data: { user: null }, error: { name, ...(status === undefined ? {} : { status }) } });
const DOWN = none("AuthRetryableFetchError", 0);
const run = () => withUser(new Request("http://t/api/data"), async (ctx) => Response.json({ id: ctx.userId, email: ctx.email }));
beforeEach(() => { h.asked = 0; h.deleted = []; });

it("no answer, then an answer: the save goes through", async () => {
  h.answers = [DOWN, USER];
  const res = await run();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ id: "u1", email: "Me@Example.com" });
  expect(h.asked).toBe(2);
});
it("no answer twice: 'try again' (503), never 'Sign in first'", async () => {
  h.answers = [DOWN];
  const res = await run();
  expect(res.status).toBe(503);
  expect(res.headers.get("Retry-After")).toBe("5");
  expect(await res.json()).toEqual({ error: "Couldn't check your sign-in just now. Try again in a moment." });
  expect(h.asked).toBe(2);
});
it.each([["no session", none("AuthSessionMissingError", 400)], ["a session that ended", none("AuthApiError", 401)]])("%s: 'Sign in first' (401) on the first answer, as before", async (_n, a) => {
  h.answers = [a, USER];
  const res = await run();
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: "Sign in first" });
  expect(h.asked).toBe(1);
});
it("signed in: asked once", async () => {
  h.answers = [USER];
  expect((await run()).status).toBe(200);
  expect(h.asked).toBe(1);
});

// Deleting an account checks the typed email against the account's. It asked the account service a second time for it: a hiccup there
// read as an empty email, and the right one was refused as "Type your account email exactly".
const del = (email: string) => DELETE(new Request("http://t/api/account", { method: "DELETE", headers: { "content-type": "application/json", origin: "http://t" }, body: JSON.stringify({ email }) }));
it("delete account: the email the guard verified is the one compared, and the account service is asked once", async () => {
  h.answers = [USER, DOWN];   // a second ask would get no answer
  const res = await del(" me@example.com ");
  expect(await res.json()).toEqual({ deleted: true });
  expect(h.deleted).toEqual(["u1"]);
  expect(h.asked).toBe(1);
});
it("delete account: another email is still refused, and nothing is deleted", async () => {
  h.answers = [USER];
  const res = await del("other@example.com");
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "Type your account email exactly to confirm." });
  expect(h.deleted).toEqual([]);
});
