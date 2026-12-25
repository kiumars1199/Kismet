// A search box is drawn before its code starts, a second or two on a slow phone. What is typed in that time must still be there after (Dec 25).
import { expect, test } from "@playwright/test";

const slow = /_next\/static\/chunks\//;
for (const [path, label] of [["/check/combo", "Add a bet by link or words"], ["/check", "Bet link or words"], ["/combos", "Search a team or game to add"], ["/markets", "Search all bets"]] as const) {
  test(`${path}: words typed before the code starts stay and are searched for`, async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 956 });
    let open = () => {};
    const gate = new Promise<void>((ok) => { open = ok; });
    await page.route(slow, async (r) => { await gate; await r.continue().catch(() => {}); });
    await page.goto(path, { waitUntil: "commit" });
    const box = page.getByLabel(label);
    await box.click();   // tapped first, as a person does: typing before the box is on screen goes nowhere
    await expect(box).toBeFocused();
    await box.pressSequentially("texans");
    await expect(box).toHaveValue("texans");
    const asked = page.waitForRequest((r) => /[?&]q=texans/.test(r.url()));
    open();
    await asked;
    await expect(box).toHaveValue("texans");
  });
}

test("Check pressed before the code starts looks the words up", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.route(slow, (r) => r.abort());
  await page.goto("/check", { waitUntil: "commit" });
  await page.getByLabel("Bet link or words").fill("texans");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page).toHaveURL(/\/check\?find=texans$/);
});
