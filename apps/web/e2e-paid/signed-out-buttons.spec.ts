// The sign-in ended with the page still open (signed out in another tab, or it ran out). These buttons answered "Try again" or "Sign in to use
// this." with no way to do it (Dec 25). e2e-paid/plan-signin-ended.spec.ts is the same for Start trial.
import { expect, test, type Page } from "./fixtures";

async function member(page: Page): Promise<string> {
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `signed-out-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url);
  await expect(page).toHaveURL(/\/onboarding/);
  return email;
}

test("the morning email's switch goes back and the page offers Log in", async ({ page, context }) => {
  await member(page);
  await page.goto("/alerts");
  const box = page.getByTestId("morning-email"), sw = box.getByRole("switch");
  await expect(sw).toBeVisible();
  const was = await sw.getAttribute("aria-checked");
  await context.clearCookies();
  await sw.click();
  const note = page.getByTestId("save-failed");
  await expect(note).toContainText("You're signed out, so that wasn't saved.");
  await expect(note.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login?next=%2Falerts");
  await expect(sw).toHaveAttribute("aria-checked", was!);
  await expect(box.getByText("Try again")).toHaveCount(0);
});

test("Take a break and Delete account open Log in, and come back to the account", async ({ page, context }) => {
  const email = await member(page);
  await page.goto("/account");
  await page.getByTestId("pause-24h").click();
  const signedIn = await context.cookies();
  await context.clearCookies();
  await page.getByTestId("pause-confirm").click();
  await expect(page).toHaveURL(/\/login\?next=%2Faccount&ended=1$/);

  await context.addCookies(signedIn);
  await page.goto("/account");
  await expect(page.getByTestId("pause-card"), "the break did not start").toBeVisible();
  await page.getByRole("button", { name: "Delete account…" }).click();
  await page.getByLabel(`Type ${email} to confirm`).fill(email);
  await context.clearCookies();
  await page.getByRole("dialog").getByRole("button", { name: /Delete/ }).last().click();
  await expect(page).toHaveURL(/\/login\?next=%2Faccount&ended=1$/);
});
