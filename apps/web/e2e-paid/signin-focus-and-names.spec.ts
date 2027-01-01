// Two places the sign-in form lost a keyboard or screen-reader user (accessibility read, Jan 1): an email that cannot be one was
// refused at the top of the form with the email box knowing nothing of it, and "Use a different email" took the focus away with its card.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("an email that cannot be one: the box is marked, described by the refusal, and focused, with the refusal still in view", async ({ page }) => {
  await page.goto("/login");
  const email = page.getByLabel("Email", { exact: true });
  await expect(page.getByRole("button", { name: "Log in" })).toBeEnabled({ timeout: 30_000 });
  await expect(email).not.toHaveAttribute("aria-invalid", /.*/);
  await email.fill("sam@example");
  await page.locator('input[type="password"]').fill("a-long-password-1");
  await page.getByRole("button", { name: "Log in" }).click();
  const alert = page.getByRole("alert").filter({ hasText: "missing its ending" });
  await expect(alert).toBeVisible();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  expect(await email.getAttribute("aria-describedby")).toBe(await alert.getAttribute("id"));
  await expect(email).toBeFocused();
  await expect(alert).toBeInViewport();
  // the same address again, from the password box: the refusal is already up, and the focus still goes back to the email box
  await page.locator('input[type="password"]').focus();
  await page.keyboard.press("Enter");
  await expect(email).toBeFocused();
  // put right: the mark goes with the refusal
  await email.fill("sam@example.com");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(email).not.toHaveAttribute("aria-invalid", /.*/);
});

test("Check your email → Use a different email: the focus lands in the email box, not at the top of the page", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Log in" })).toBeEnabled({ timeout: 30_000 });   // the page's scripts are here
  await page.getByRole("tab", { name: "Email link" }).click();
  const email = page.getByLabel("Email", { exact: true });
  await email.fill(`focus-${Date.now()}@example.com`);
  await page.getByRole("checkbox").first().check();   // 18 or older, and the terms
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Use a different email" }).press("Enter");
  await expect(page.getByLabel("Email", { exact: true })).toBeFocused();
});
