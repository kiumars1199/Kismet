import { describe, expect, it, vi } from "vitest";
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
const { termsTime } = await import("@/lib/auth/terms");

describe("terms cookie time (audit, Dec 12)", () => {
  const now = Date.parse("2026-12-12T00:00:00Z");
  it("takes a time within the last hour, in our own format", () => {
    expect(termsTime("2026-12-11T23:30:00.000Z", now)).toBe("2026-12-11T23:30:00.000Z");
    expect(termsTime("Fri, 11 Dec 2026 23:30:00 GMT", now)).toBe("2026-12-11T23:30:00.000Z");
  });
  it("refuses an edited cookie: too old, in the future, junk, empty", () => {
    expect(termsTime("1990-01-01T00:00:00Z", now)).toBeNull();
    expect(termsTime("2027-01-01T00:00:00Z", now)).toBeNull();
    expect(termsTime("yes", now)).toBeNull();
    expect(termsTime("", now)).toBeNull();
    expect(termsTime(null, now)).toBeNull();
  });
});
