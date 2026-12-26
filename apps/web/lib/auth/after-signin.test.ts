import { describe, expect, it } from "vitest";
import { afterSignIn } from "./after-signin";

describe("afterSignIn", () => {
  it("a new account goes through setup, carrying the page it came for", () => {
    expect(afterSignIn("/", false)).toBe("/onboarding?next=%2F");
    expect(afterSignIn("/m/123?side=1", false)).toBe("/onboarding?next=%2Fm%2F123%3Fside%3D1");
    expect(afterSignIn("/pricing", false)).toBe("/onboarding?next=%2Fpricing");
  });
  it("a new account that tapped Start trial goes straight to that plan's checkout", () => {
    for (const s of ["pro_monthly", "pro_yearly", "premium_monthly", "premium_yearly"]) expect(afterSignIn(`/pricing?start=${s}`, false)).toBe(`/pricing?start=${s}`);
  });
  it("only the exact trial link skips setup", () => {
    for (const next of ["/pricing?start=free_yearly", "/pricing?start=pro_yearly&x=1", "/pricing?start=pro", "/pricing/x?start=pro_yearly", "/account?start=pro_yearly"]) {
      expect(afterSignIn(next, false)).toBe(`/onboarding?next=${encodeURIComponent(next)}`);
    }
  });
  it("an account that finished setup goes to the page", () => {
    expect(afterSignIn("/", true)).toBe("/");
    expect(afterSignIn("/pricing?start=pro_yearly", true)).toBe("/pricing?start=pro_yearly");
  });
});
