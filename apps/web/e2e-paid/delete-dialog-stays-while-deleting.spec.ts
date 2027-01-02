// Jan 2: while "Delete permanently" was on its way, "Keep my account", the X, Escape and a tap outside all still shut the window, as
// if the account were kept; seconds later the page jumped to "account deleted" (or an error had nowhere to show). And "Keep my
// account" left the typed address in the box, so the window reopened with "Delete permanently" already lit.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the delete window can't be shut while deleting, shows a failure, and forgets the typed address when closed", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `stay-${Date.now()}@example.com`;
  await page.goto("/signup");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });

  // the delete is held, then fails: the account stays, so the window's behaviour can be watched without losing it
  let answer: () => void = () => {};
  const held = new Promise<void>((r) => { answer = r; });
  await page.route("**/api/account", async (route) => {
    if (route.request().method() !== "DELETE") return route.continue();
    await held;
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Couldn't delete the account. Try again." }) });
  });
  await page.goto("/account");
  await page.getByRole("button", { name: "Delete account…" }).click();
  const box = page.getByLabel(`Type ${email} to confirm`);
  await box.fill(email);
  await page.getByRole("button", { name: "Delete permanently" }).click();
  const going = page.getByRole("button", { name: "Deleting…" });
  await expect(going).toBeVisible();
  const keep = page.getByRole("button", { name: "Keep my account" });
  await expect(keep).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");   // the browser lets a second one through: the window comes straight back
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.evaluate(() => document.querySelector("dialog")!.matches(":modal"))).toBe(true);
  await page.getByRole("button", { name: "Close" }).click();
  await page.mouse.click(5, 5);   // outside the window
  await expect(going).toBeVisible();
  await expect(page.getByRole("dialog")).toBeVisible();

  answer();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't delete the account. Try again." })).toBeVisible();
  await expect(keep).toBeEnabled();
  await keep.click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Delete account…" }).click();
  await expect(box).toHaveValue("");
  await expect(page.getByRole("button", { name: "Delete permanently" })).toBeDisabled();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't delete" })).toHaveCount(0);
});
