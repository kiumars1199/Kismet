// Check a bet's search (Dec 24): typing a team gave "Boston at Toronto: Boston not to win", the other team's bet in worse words, and never the
// team's own bet to win.
import { expect, test } from "./fixtures";

test("a team typed into Check a bet is offered as that team to win, never 'not to win'", async ({ request }) => {
  const res = await request.get("/api/check/search?q=boston&kalshi=1");
  expect(res.ok()).toBe(true);
  const kalshi = ((await res.json()).markets as { id: string; question: string; side_index: number }[]).filter((m) => m.id.startsWith("kalshi:"));
  expect(kalshi.length).toBeGreaterThan(0);
  for (const m of kalshi) expect(m.question).not.toMatch(/not to win/);
  const own = kalshi.find((m) => m.id === "kalshi:KXNHLGAME-26DEC08BOSTOR-BOS");
  expect(own).toMatchObject({ side_index: 0 });
  expect(own!.question).toMatch(/^Boston to beat /);
});
