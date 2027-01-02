// Jan 2: a sign-in link the account service held back for a moment (too many at once) was reported as expired or used. It is still good.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("Log in after a held link says to wait and tap it again, in view, within the screen", async ({ page }) => {
  await page.goto("/login?error=held&next=%2Fbets");
  const note = page.getByRole("alert").filter({ hasText: "We couldn't check that link just now. Wait a minute, then tap the link in your email again: it still works." });
  await expect(note).toBeVisible();
  await expect(note).toBeInViewport();
  await expect(page.getByText("may have expired")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
