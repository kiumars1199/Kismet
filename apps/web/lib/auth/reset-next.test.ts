// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import { keepResetNext, RESET_NEXT_KEY, RESET_NEXT_MS, resetNextOk, takeResetNext } from "./reset-next";

beforeEach(() => window.localStorage.clear());

it("kept, then read once", () => {
  keepResetNext("/check?m=6417673&side=1", 1_000);
  expect(takeResetNext(2_000)).toBe("/check?m=6417673&side=1");
  expect(takeResetNext(2_000)).toBeNull();
});

it("too old (a reset link lasts 15 minutes), or from the future: Today", () => {
  keepResetNext("/pricing", 1_000);
  expect(takeResetNext(1_000 + RESET_NEXT_MS + 1)).toBeNull();
  keepResetNext("/pricing", 5_000);
  expect(takeResetNext(1_000)).toBeNull();
});

it("nowhere worth keeping clears an older note", () => {
  keepResetNext("/pricing", 1_000);
  keepResetNext("/", 1_500);
  expect(window.localStorage.getItem(RESET_NEXT_KEY)).toBeNull();
});

it.each(["/check", "/pricing?start=pro_yearly", "/m/6417673?side=1", "/bets#top"])("%s is a place to go back to", (p) => expect(resetNextOk(p)).toBe(true));
it.each(["/", "", "//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "/login", "/login?next=%2Fcheck", "/signup", "/reset-password", "/auth/confirm", "/onboarding", "/a\nb", null, 5])("%j is not", (p) => expect(resetNextOk(p)).toBe(false));

it("a note someone else wrote into storage is not trusted", () => {
  window.localStorage.setItem(RESET_NEXT_KEY, JSON.stringify({ next: "//evil.example", at: 1_000 }));
  expect(takeResetNext(2_000)).toBeNull();
  window.localStorage.setItem(RESET_NEXT_KEY, "not json");
  expect(takeResetNext(2_000)).toBeNull();
});
