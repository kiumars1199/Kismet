// Dec 26: the page's own "who is this?" took no answer from the account service as "signed out": one hiccup drew a paying customer's
// page as Free, or sent Account to "Create your free account". It asks once more now, as middleware.ts and /api/me already do.
import { beforeEach, expect, it, vi } from "vitest";

type Answer = { data: { user: unknown }; error: null | { name: string; status?: number } };
const h = vi.hoisted(() => ({ answers: [] as Answer[], asked: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
vi.mock("@/lib/config", async (orig) => ({ ...(await orig<object>()), DEMO_MODE: false }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({
  auth: {
    getUser: async () => { h.asked++; return h.answers.length > 1 ? h.answers.shift()! : h.answers[0]!; },
    getSession: async () => ({ data: { session: null } }),
  },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { tier: "pro", status: "active" }, error: null, status: 200 }) }) }) }),
}) }));
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "k");
const { getUser, getMe } = await import("@/lib/auth/server");

const USER: Answer = { data: { user: { id: "u1", email: "a@example.com", email_confirmed_at: "2026-01-01", app_metadata: {} } }, error: null };
const none = (name: string, status?: number): Answer => ({ data: { user: null }, error: { name, ...(status === undefined ? {} : { status }) } });
beforeEach(() => { h.asked = 0; });

it.each([["no answer at all", none("AuthRetryableFetchError", 0)], ["a 503", none("AuthRetryableFetchError", 503)], ["its own 500", none("AuthApiError", 500)]])(
  "%s, then an answer: signed in, on their plan", async (_n, first) => {
    h.answers = [first, USER];
    expect((await getMe()).tier).toBe("pro");
    expect(h.asked).toBe(2);
  });
it("no answer twice: nobody, as before (the wall and /api/me say 'not available right now')", async () => {
  h.answers = [none("AuthRetryableFetchError", 0)];
  expect(await getUser()).toBeNull();
  expect(h.asked).toBe(2);
});
it.each([["no session in this browser", none("AuthSessionMissingError", 400)], ["a session that ended", none("AuthApiError", 401)], ["a refused token", none("AuthApiError", 403)]])(
  "%s: signed out, and not asked twice", async (_n, first) => {
    h.answers = [first, USER];
    expect(await getUser()).toBeNull();
    expect(h.asked).toBe(1);
  });
it("signed in on the first answer: asked once", async () => {
  h.answers = [USER];
  expect((await getUser())?.id).toBe("u1");
  expect(h.asked).toBe(1);
});
