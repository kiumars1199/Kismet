// S6: Kelly sizing at the defaults (win chance 60%, price 50%) gives a full Kelly of 17% after Kalshi's fee, which it starts on (Dec 27), and 20% with no fee.
import { expect, test } from "@playwright/test";

test("S6 Kelly calculator: q=0.6, p=0.5 gives 17% after Kalshi's fee, 20% without", async ({ page }) => {
  await page.goto("/tools");
  await page.getByRole("tab", { name: "Bet size" }).click();
  await expect(page.getByLabel("Win chance (%)")).toHaveValue("60");
  await expect(page.getByTestId("full-kelly")).toHaveText("17%");
  await page.getByLabel("Fee", { exact: true }).selectOption({ label: "No fee" });
  await expect(page.getByTestId("full-kelly")).toHaveText("20%");
});

test("the first calculator: what a $20 bet pays on Kalshi after its fee, and with American odds (Dec 24)", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/tools");
  await page.getByLabel("You bet").fill("20");
  await expect(page.getByTestId("payout-back")).toHaveText(/^\$28\.\d\d$/);   // 68% price: 20 / (0.68 + 0.07 x 0.68 x 0.32)
  await page.getByText("+150 odds", { exact: true }).click();
  await expect(page.getByTestId("payout-back")).toHaveText("$50.00");
  await expect(page.getByText("No fee counted.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});

test("minus odds on an iPhone, whose number pad has no minus key: a switch (Dec 27)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/tools");
  await page.getByText("+150 odds", { exact: true }).click();
  const odds = page.getByLabel(/^American odds/), back = page.getByTestId("payout-back");
  await odds.fill("200");
  await expect(back).toHaveText("$30.00");
  await page.getByRole("radio", { name: "−", exact: true }).click();
  await expect(back).toHaveText("$15.00");
  await expect(odds).toHaveValue("200");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("radio", { name: "+", exact: true }).click();
  await expect(back).toHaveText("$30.00");
  await odds.fill("");
  await odds.pressSequentially("-400");   // a computer's keyboard has one
  await expect(back).toHaveText("$12.50");
  await expect(page.getByRole("radio", { name: "−", exact: true })).toHaveAttribute("aria-checked", "true");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});

test("a calculator keeps what was typed while another page is open (Dec 28)", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/tools");
  await page.getByRole("tab", { name: "Fee" }).click();
  await page.getByLabel("Shares").fill("25");
  await page.getByRole("navigation").getByRole("link", { name: "Parlay" }).last().click();
  await expect(page).toHaveURL(/\/combos/);
  await page.goBack();
  await expect(page).toHaveURL(/\/tools/);
  await expect(page.getByRole("tab", { name: "Fee" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Shares")).toHaveValue("25");
});
