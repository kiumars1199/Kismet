// Jan 2: the page shell's "is someone signed in?" hint counted any "sb-" cookie. Asking for an email link or a password reset leaves
// the sign-in-in-progress cookie ("…-code-verifier") for over a year, so a visitor with no account got the signed-in shell.
import { beforeEach, expect, it, vi } from "vitest";

const jar = { names: [] as string[] };
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => jar.names.map((name) => ({ name, value: "v" })), get: () => undefined }), headers: async () => new Headers() }));
const { hasSessionCookie } = await import("@/lib/zone-server");

beforeEach(() => { jar.names = []; });

it.each([
  [["sb-abc-auth-token"], true],
  [["sb-abc-auth-token.0", "sb-abc-auth-token.1"], true],
  [["tz", "sb-abc-auth-token"], true],
  [["sb-abc-auth-token-code-verifier"], false],
  [["sb-abc-auth-token-code-verifier", "tz", "me_topics"], false],
  [[], false],
])("cookies %j: signed-in hint %s", async (names, want) => {
  jar.names = names;
  expect(await hasSessionCookie()).toBe(want);
});
