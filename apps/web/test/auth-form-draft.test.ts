// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { DRAFT_KEY, DRAFT_MS, keepDraft, recallDraft } from "@/lib/auth/form-draft";

describe("the half-filled sign-in form, kept across a reload (lib/auth/form-draft.ts)", () => {
  beforeEach(() => sessionStorage.clear());

  it("comes back on a reload or Back/Forward, for the same form", () => {
    keepDraft({ email: "sam@example.com", tab: "link", mode: "signup" }, 1_000);
    expect(recallDraft("signup", "reload", 2_000)).toEqual({ email: "sam@example.com", tab: "link", mode: "signup" });
    expect(recallDraft("signup", "back_forward", 2_000)?.email).toBe("sam@example.com");
    expect(recallDraft("login", "reload", 2_000)).toBeNull();          // the other form's
    expect(recallDraft("signup", "reload", 2_000)).not.toBeNull();     // and still there for its own
  });

  it("a fresh visit starts empty and forgets it", () => {
    keepDraft({ email: "sam@example.com", tab: "password", mode: "login" }, 1_000);
    expect(recallDraft("login", "navigate", 2_000)).toBeNull();
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("lasts 15 minutes", () => {
    keepDraft({ email: "sam@example.com", tab: "password", mode: "login" }, 1_000);
    expect(recallDraft("login", "reload", 1_000 + DRAFT_MS - 1)).not.toBeNull();
    expect(recallDraft("login", "reload", 1_000 + DRAFT_MS)).toBeNull();
  });

  it("never holds a password or the 18+ box, and only what is worth keeping", () => {
    keepDraft({ email: "sam@example.com", tab: "password", mode: "signup", ...({ password: "hunter2hunter2", accept: true } as object) }, 1_000);
    expect(sessionStorage.getItem(DRAFT_KEY)).not.toContain("hunter2");
    expect(Object.keys(JSON.parse(sessionStorage.getItem(DRAFT_KEY)!)).sort()).toEqual(["at", "email", "mode", "tab"]);
    keepDraft({ email: "", tab: "password", mode: "signup" });
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();               // an untouched form leaves nothing
    keepDraft({ email: "", tab: "link", mode: "signup" }, 1_000);
    expect(recallDraft("signup", "reload", 2_000)).toEqual({ email: "", tab: "link", mode: "signup" });
    keepDraft(null);
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("the other form, untouched, leaves this one's draft alone", () => {
    keepDraft({ email: "sam@example.com", tab: "link", mode: "signup" }, 1_000);
    keepDraft({ email: "", tab: "password", mode: "login" }, 1_500);   // Log in opened by mistake, nothing typed
    expect(recallDraft("signup", "back_forward", 2_000)?.email).toBe("sam@example.com");
    keepDraft({ email: "", tab: "password", mode: "signup" }, 2_500);  // cleared on its own form: gone
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("a broken record is dropped", () => {
    sessionStorage.setItem(DRAFT_KEY, "{not json");
    expect(recallDraft("signup", "reload")).toBeNull();
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ email: 5, tab: "x", mode: "signup", at: 1 }));
    expect(recallDraft("signup", "reload", 2)).toBeNull();
    expect(sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });
});

// Jan 2: "Already have an account? Log in" under Sign up opened an empty Log in: the address had to be typed again.
describe("the address follows a tap to the other form", () => {
  it("is carried to the other form reached inside the site, trimmed, and not to the form it was typed on", async () => {
    const { carriedEmail, keepDraft } = await import("@/lib/auth/form-draft");
    keepDraft({ email: " sam@example.com ", tab: "link", mode: "signup" }, 1_000);
    expect(carriedEmail("login", true, 2_000)).toBe("sam@example.com");
    expect(carriedEmail("signup", true, 2_000)).toBe("");
  });
  it("not on a fresh load of the page, not after 15 minutes, not from a broken record", async () => {
    const { carriedEmail, keepDraft, DRAFT_KEY, DRAFT_MS } = await import("@/lib/auth/form-draft");
    keepDraft({ email: "sam@example.com", tab: "password", mode: "signup" }, 1_000);
    expect(carriedEmail("login", false, 2_000)).toBe("");
    expect(carriedEmail("login", true, 1_000 + DRAFT_MS)).toBe("");
    window.sessionStorage.setItem(DRAFT_KEY, "{not json");
    expect(carriedEmail("login", true, 2_000)).toBe("");
    window.sessionStorage.removeItem(DRAFT_KEY);
    expect(carriedEmail("login", true, 2_000)).toBe("");
  });
});
