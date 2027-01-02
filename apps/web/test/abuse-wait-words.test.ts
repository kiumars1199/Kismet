// Dec 26: every limit said "try again shortly", whatever the wait. The checkout limit runs for an hour.
import { afterEach, expect, it, vi } from "vitest";
import { tooMany, waitWords } from "@/lib/abuse";

afterEach(() => vi.useRealTimers());

it("says how long, in words a person reads", () => {
  expect(waitWords(1)).toBe("Wait a minute and try again.");
  expect(waitWords(60)).toBe("Wait a minute and try again.");
  expect(waitWords(90)).toBe("Wait a minute and try again.");
  expect(waitWords(91)).toBe("Try again in about 2 minutes.");
  expect(waitWords(14 * 60 + 5)).toBe("Try again in about 15 minutes.");
  expect(waitWords(3_600)).toBe("Try again in about 60 minutes.");
  expect(waitWords(5_400)).toBe("Try again in about 2 hours.");
  expect(waitWords(86_400)).toBe("Try again in about 24 hours.");
});
it("the refusal carries the wait in its message and in Retry-After", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
  const soon = tooMany(Date.now() + 30_000);
  expect(soon.status).toBe(429);
  expect(soon.headers.get("Retry-After")).toBe("30");
  expect((await soon.json()).error).toBe("Too many tries. Wait a minute and try again.");
  const later = tooMany(Date.now() + 40 * 60_000);
  expect(later.headers.get("Retry-After")).toBe("2400");
  expect((await later.json()).error).toBe("Too many tries. Try again in about 40 minutes.");
  expect((await tooMany(Date.now() - 5_000).json()).error, "a limit already over").toBe("Too many tries. Wait a minute and try again.");
});
