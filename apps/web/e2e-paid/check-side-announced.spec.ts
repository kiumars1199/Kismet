// Switching sides on a checked bet (Dec 28, accessibility review): tapping "Colts" swapped the whole answer and a screen reader heard
// only the button. The new side and its verdict are now said in the page's status line.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the other side is said, with its verdict; the same side again says nothing new", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `side-${Date.now()}` });
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const said = page.getByTestId("check-answer-said");
  await expect(said).toHaveText("The result is below.");
  const live = page.getByRole("main").locator('[role="status"][aria-live="polite"]').filter({ has: said });
  await expect(live).toHaveCount(1);

  const sides = page.getByTestId("check-verdict-card").locator("button[aria-pressed]");
  await expect(sides).toHaveCount(2);
  const other = sides.filter({ hasNot: page.locator('[aria-pressed="true"]') }).and(page.locator('[aria-pressed="false"]'));
  const name = (await other.first().textContent())!.trim();
  await other.first().click();
  await expect(said).toContainText(`Now showing ${name}.`);
  const text = (await said.textContent())!;
  const line = await page.getByTestId("check-verdict-line").textContent().catch(() => null);
  if (line) expect(text, "the verdict on screen is the one said").toContain(line);
  expect((await said.boundingBox())!.width, "takes no room").toBeLessThanOrEqual(1);

  // the side already showing: nothing new to say
  await page.locator('button[aria-pressed="true"]').filter({ hasText: name }).first().click();
  await expect(said).toHaveText(text);
});
