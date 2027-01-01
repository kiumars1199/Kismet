// "Did you mean gmail.com?" arrived as a new piece of the page with its words already in it, which a screen reader does not reliably
// read out: the button was pressed, nothing was sent, nothing was said (accessibility read, Jan 1). The part of the page that speaks is
// there from the start, takes no room while empty, and the corrected box gets the focus the suggestion's button gave up.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the suggestion comes into a live part of the page that was already there, moved nothing while empty, and hands its focus to the email box", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled({ timeout: 30_000 });
  const email = page.getByLabel("Email", { exact: true });
  const live = page.locator('form [aria-live="polite"]').first();
  await expect(live).toBeAttached();
  await expect(live).toBeEmpty();
  // empty, it takes no room: with it taken out of the layout altogether, the password box stays exactly where it is
  const moved = await page.evaluate(() => {
    const live = document.querySelector<HTMLElement>('form [aria-live="polite"]')!, pw = document.querySelector<HTMLElement>('input[type="password"]')!;
    const before = pw.getBoundingClientRect().top;
    live.style.display = "none";
    const after = pw.getBoundingClientRect().top;
    live.style.display = "";
    return before - after;
  });
  expect(moved).toBe(0);
  await email.fill("sam@gmial.com");
  await page.locator('input[type="password"]').fill("a-long-password-1");
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(live.getByTestId("email-typo")).toBeVisible();
  await page.getByTestId("email-typo-fix").press("Enter");
  await expect(email).toHaveValue("sam@gmail.com");
  await expect(email).toBeFocused();
  await expect(live).toBeEmpty();
});
