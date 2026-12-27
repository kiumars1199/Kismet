// Pricing (Dec 27): the Compare plans table's header read "Pro · $11.99/mo" whatever was chosen above it. With Yearly on, which is how the
// page opens, the cards said "$119.99/yr · that's $10/mo" and the table "$11.99/mo": two prices for one plan. The header follows the choice.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the Compare plans header shows the price for the period chosen above, and changes with it", async ({ page }) => {
  await page.goto("/pricing");
  const head = page.getByRole("region", { name: "Compare plans table" }).locator("thead");
  const pro = head.locator("th").nth(2), premium = head.locator("th").nth(3);
  // as the page opens: Yearly, the same price as the cards
  await expect(page.getByRole("radio", { name: /Yearly/ })).toBeChecked();
  await expect(pro.locator("[data-price=yearly]")).toBeVisible();
  await expect(pro.locator("[data-price=monthly]")).toBeHidden();
  expect((await pro.innerText()).replace(/\s+/g, " ").trim()).toBe("Pro · $119.99/yr");
  expect((await premium.innerText()).replace(/\s+/g, " ").trim()).toBe("Premium · $199.99/yr");

  await expect(async () => {   // the toggle works once the page's code has started
    await page.getByTestId("period-monthly").click();
    await expect(page.getByTestId("period-monthly")).toBeChecked({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  expect((await pro.innerText()).replace(/\s+/g, " ").trim()).toBe("Pro · $11.99/mo");
  expect((await premium.innerText()).replace(/\s+/g, " ").trim()).toBe("Premium · $19.99/mo");
  await expect(pro.locator("[data-price=yearly]")).toBeHidden();

  await page.getByRole("radio", { name: /Yearly/ }).click();
  expect((await pro.innerText()).replace(/\s+/g, " ").trim()).toBe("Pro · $119.99/yr");
  // the table still fits the phone
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  const box = (await page.getByRole("region", { name: "Compare plans table" }).locator("table").boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(441);
});
