// Check pressed before the page's code has started (Dec 27). The form itself then opens /check?find=<what was typed>, and the page only
// searched as if those words were being typed: quiet, and never for a link. So a pasted link sat in the box with nothing under it, and
// words that match nothing, or a single letter, said nothing at all. The address is answered as the press on Check it was.
import { expect, test } from "./fixtures";

// a device of its own: the link below is a check, and signed-out visitors share one a day per device
test.use({ viewport: { width: 440, height: 956 }, extraHTTPHeaders: { "x-e2e-device": `early-press-${Date.now()}` } });

const POLY = "https://polymarket.com/event/nfl-ind-hou-2026-11-20";
const open = (find: string) => `/check?${new URLSearchParams({ find })}`;

test("a link pressed early is checked: the bet's figures are on screen", async ({ page }) => {
  // the press itself: the page is up, its code is held back, the link is typed and Check is tapped
  let hold = true;
  await page.route("**/_next/static/chunks/**", (route) => (hold ? route.abort() : route.continue()));
  await page.goto("/check", { waitUntil: "commit" });
  await page.locator("#check-q").fill(POLY);
  hold = false;
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("check-problem")).toHaveCount(0);
  await expect(page.locator("#check-q")).toHaveValue(POLY);
  // the link is not left in the address; the result has its own (check-link-result-keeps-address.spec.ts), which a refresh re-opens for free
  await expect(page).toHaveURL(/\/check\?m=[^&]+&side=[01]$/);
});

for (const [what, find, says] of [
  ["words that match nothing", "zzqqxx", "No open bets match those words. Try a team or a topic."],
  ["a single letter", "a", "Type a team or a topic, at least 2 letters."],
  ["another site's link", "https://espn.com/nba", "We can only read Kalshi and Polymarket links. Try the team or topic instead."],
  ["a Kalshi page that is not a bet", "https://kalshi.com/sports", "That Kalshi link doesn't go to a bet. Open the bet on Kalshi and copy its link."],
  ["a link to a bet we don't have", "https://kalshi.com/markets/kxnope/nope/kxnope-26", "We couldn't find an open bet at that link. Try searching by words above."],
] as const) {
  test(`${what}: the page says so`, async ({ page }) => {
    await page.goto(open(find));
    await expect(page.locator("main [role=alert]").filter({ hasText: says })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#check-q")).toHaveValue(find);
  });
}

test("words that match still list their bets, with one search", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/check/search")) asked.push(new URL(r.url()).searchParams.get("q") ?? ""); });
  await page.goto(open("lakers"));
  await expect(page.getByText("Lakers at Celtics: Boston to win")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1_500);
  expect(asked).toEqual(["lakers"]);
  await expect(page.getByTestId("check-problem")).toHaveCount(0);
  await expect(page).toHaveURL(/\/check\?find=lakers$/);   // words stay in the address, for Back and a refresh
});
