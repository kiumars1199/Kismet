// Jan 2: a link pasted into a sentence keeps the sentence's last character in chat apps and mail, and the page said
// "This page doesn't exist" for a page that is there.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a link that ends with a full stop, a comma or a bracket opens the page", async ({ page }) => {
  await page.goto("/pricing.");
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(page.getByTestId("period-monthly")).toBeVisible();

  await page.goto("/Pricing).");
  await expect(page).toHaveURL(/\/pricing$/);

  await page.goto("/about,");
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { level: 1, name: "How it works" })).toBeVisible();

  // a page that does not exist still says so
  const res = await page.goto("/does-not-exist.");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("main")).toContainText("This page doesn't exist");
});
