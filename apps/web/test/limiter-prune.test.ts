import { describe, expect, it } from "vitest";
import { memoryLimiter } from "@/lib/abuse";

describe("memoryLimiter: old keys are dropped (audit, Dec 12)", () => {
  it("a key past its window is forgotten once the map is big; a live key keeps its count", async () => {
    let t = 1_000_000;
    const l = memoryLimiter(() => t);
    for (let i = 0; i < 15; i++) await l.limit("auth_ip", "live");
    for (let i = 0; i < 50_001; i++) await l.limit("markets", `old${i}`);
    t += 61_000;   // every key is past its 1-minute window
    for (let i = 0; i < 15; i++) await l.limit("auth_ip", "live");
    expect((await l.limit("auth_ip", "live")).ok).toBe(false);   // still counted after the prune
    t += 61_000;
    expect((await l.limit("auth_ip", "live")).ok).toBe(true);
  });
  it("hourly row counters keep this hour's total", async () => {
    let t = 0;
    const l = memoryLimiter(() => t);
    for (let i = 0; i < 50_001; i++) await l.rows(`u${i}`, 1);
    t = 3_600_000;
    expect(await l.rows("me", 3)).toBe(3);
    expect(await l.rows("me", 2)).toBe(5);
  });
});
