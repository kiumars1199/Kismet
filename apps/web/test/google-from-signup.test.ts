// Google started on "Create your free account" and ended on "tick the box" or "try again in a moment" landed on Log in (review, Jan 1).
import { expect, it } from "vitest";
import { fromSignup } from "@/lib/auth/from-signup";

const from = (v: string | null) => new URLSearchParams(v === null ? "" : { from: v });

it("tick the box, and unavailable, go back to Sign up with everything else kept", () => {
  expect(fromSignup("/login?error=terms&next=%2Fpricing", from("signup"))).toBe("/signup?error=terms&next=%2Fpricing");
  expect(fromSignup("/login?error=unavailable&next=%2F", from("signup"))).toBe("/signup?error=unavailable&next=%2F");
  expect(fromSignup("/login?error=unavailable", from("signup"))).toBe("/signup?error=unavailable");
});
it("other endings, a sign-in that worked, and Google started from Log in are left alone", () => {
  for (const to of ["/login?error=closed&next=%2F", "/login?error=link&next=%2F", "/login?error=termsx", "/", "/onboarding?next=%2Fcheck", "/pricing?x=/login?error=terms"]) expect(fromSignup(to, from("signup")), to).toBe(to);
  for (const v of [null, "login", "", "//evil.test", "signup "]) expect(fromSignup("/login?error=terms&next=%2F", from(v)), String(v)).toBe("/login?error=terms&next=%2F");
});
