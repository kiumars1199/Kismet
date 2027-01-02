// "Forgot password?" answers in a line under the button. The line arrived together with its own status box, which a screen reader does
// not reliably read out, so the button seemed to do nothing (accessibility read, Jan 1). The box is there first, empty and taking no
// room, and the words come into it.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the answer to 'Forgot password?' comes into a status box that was already on the page and moved nothing while empty", async ({ page }) => {
  await page.goto("/login");
  const forgot = page.getByRole("button", { name: "Forgot password?" });
  await expect(forgot).toBeEnabled({ timeout: 30_000 });
  const box = page.locator('form [role="status"]').filter({ hasNot: page.locator("[data-testid='cookies-off']") }).last();
  await expect(box).toBeAttached();
  await expect(box).toBeEmpty();
  const moved = await box.evaluate((el: HTMLElement) => {
    const h = document.documentElement.scrollHeight, y = document.querySelector("footer")?.getBoundingClientRect().top ?? 0;
    el.style.display = "none";
    const d = [document.documentElement.scrollHeight - h, (document.querySelector("footer")?.getBoundingClientRect().top ?? 0) - y];
    el.style.display = "";
    return d;
  });
  expect(moved).toEqual([0, 0]);
  await forgot.click();
  await expect(box.getByTestId("forgot-note")).toContainText("Enter your email above");
  // the sign-up page has no such button, and no empty box for it
  await page.goto("/signup");
  await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId("forgot-note")).toHaveCount(0);
});
