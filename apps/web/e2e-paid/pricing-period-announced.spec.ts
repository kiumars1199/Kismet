// Switching Monthly/Yearly on Pricing changed every price and a screen reader heard only "Monthly, selected" (Dec 28, accessibility
// review). The new prices are now said, in a line that takes no room and is empty until someone switches.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("switching the period says the new prices; nothing is said on opening and nothing moves", async ({ page }) => {
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  const said = page.getByTestId("period-said");
  await expect(said).toHaveText("");
  await expect(said).toHaveAttribute("role", "status");
  const cardTop = async () => (await page.getByTestId("price-pro").boundingBox())!.y;
  const y0 = await cardTop();

  await page.getByTestId("period-monthly").click();
  await expect(said).toHaveText("Monthly prices: Pro $11.99 a month, Premium $19.99 a month.");
  await expect(page.getByTestId("price-pro")).toHaveText("$11.99");
  expect((await said.boundingBox())!.width, "takes no room").toBeLessThanOrEqual(1);

  await page.getByTestId("period-monthly").focus();
  await page.keyboard.press("ArrowRight");   // arrows switch too
  await expect(said).toHaveText("Yearly prices: Pro $119.99 a year, Premium $199.99 a year.");
  expect(Math.abs((await cardTop()) - y0), "the cards are where they were").toBeLessThanOrEqual(1);
});
