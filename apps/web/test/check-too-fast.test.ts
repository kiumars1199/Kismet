// 429 has two senders (Jan 1): the day's free check being used, and the shared rate limit (lib/abuse), which names a wait. The second
// was read as the first: a Pro member got the daily-limit card, and a Free visitor was marked as having no check left.
import { describe, expect, it } from "vitest";
import { tooFast } from "@/components/check/CheckClient";

const res = (status: number, headers: Record<string, string> = {}) => ({ status, headers: new Headers(headers) });
describe("tooFast", () => {
  it("a 429 that names a wait is the rate limit", () => expect(tooFast(res(429, { "Retry-After": "30" }))).toBe(true));
  it("a 429 with no wait is the daily limit", () => expect(tooFast(res(429))).toBe(false));
  it("nothing else is either", () => { expect(tooFast(res(200, { "Retry-After": "30" }))).toBe(false); expect(tooFast(res(503, { "Retry-After": "30" }))).toBe(false); });
});
