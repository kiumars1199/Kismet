// The sign-up card under a signed-out visitor's check result uses the front page's own button and line. They are written twice (importing the
// landing into the checker would put it in that page's JS), so this keeps them equal.
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { SIGNUP_CARD } = await import("@/components/check/CheckClient");
const { CTA_TEXT, NO_RISK } = await import("@/components/landing/Landing");

it("the card's button and small print are the front page's", () => {
  expect(SIGNUP_CARD.cta).toBe(CTA_TEXT);
  expect(SIGNUP_CARD.note).toBe(NO_RISK);
});
it("it promises nothing about winning, and nothing about more checks (a free account has one a day too)", () => {
  const all = Object.values(SIGNUP_CARD).join(" ");
  expect(all).not.toMatch(/guarantee|will win|profit|unlimited|more checks/i);
});
