// A friend's invite link (/invite/<code>) lands on /signup?invited=1, so that page's title and description are the card a chat app draws
// when the link is pasted. It read "Sign up free · Kismet" (Dec 25). It now says a friend invited you and what Kismet is.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { INVITED_METADATA, SIGNUP_METADATA, signupMetadata } from "@/lib/teaser";

describe("the invite link's preview", () => {
  it("says a friend invited you, and what Kismet is", async () => {
    const m = await signupMetadata("/", true);
    expect(m).toBe(INVITED_METADATA);
    expect(m.title).toEqual({ absolute: "A friend invited you to Kismet" });
    expect(m.description).toContain("today's bets most likely to win");
    expect(m.description).toContain("free. No card needed.");
  });
  it("is the Sign up page: one address, never a second copy for a search engine", () => {
    expect(INVITED_METADATA.alternates.canonical).toBe("/signup");
    expect(INVITED_METADATA.robots.index).toBe(false);
  });
  it("promises nothing: no winnings, no profit, no guarantee", () => {
    expect(`${INVITED_METADATA.title.absolute} ${INVITED_METADATA.description}`).not.toMatch(/guarantee|profit|winnings|beat the|sure|risk-free/i);
  });
  it("not invited: the ordinary Sign up words", async () => {
    expect(await signupMetadata("/")).toBe(SIGNUP_METADATA);
    expect(await signupMetadata("/pricing", false)).toBe(SIGNUP_METADATA);
  });
});
