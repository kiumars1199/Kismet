// "Forgot password?" looked untouched while its email was being asked for, and the big button above it read "One moment…" as if a
// log-in were under way. Tapped again, it sent another email each time and used up the five an address gets in 15 minutes (Jan 1).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("'Forgot password?' says it is sending, 'Log in' keeps its name, and a second tap for the same address sends nothing more", async ({ page }) => {
  let sent = 0;
  await page.route("**/api/auth/reset", async (route) => { sent++; await new Promise((r) => setTimeout(r, 1_200)); await route.continue(); });
  await page.goto("/login");
  const forgot = page.getByRole("button", { name: "Forgot password?" });
  await expect(forgot).toBeEnabled({ timeout: 30_000 });
  await page.getByLabel("Email", { exact: true }).fill(`fsw-${Date.now()}@example.com`);
  await forgot.click();
  const sending = page.getByRole("button", { name: "Sending…" });
  await expect(sending).toBeDisabled();
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeDisabled();   // still not tappable, but not claiming a log-in
  await expect(page.getByRole("button", { name: "One moment…" })).toHaveCount(0);
  await expect(page.getByTestId("forgot-note")).toContainText("we sent a reset link", { timeout: 15_000 });
  await expect(forgot).toBeEnabled();
  expect(sent).toBe(1);
  await forgot.click();
  await expect(page.getByTestId("forgot-note")).toContainText("We already asked for that link a moment ago");   // the tap is seen to have done something
  await page.waitForTimeout(600);
  expect(sent, "the same address, seconds later: the answer already given").toBe(1);
  // another address is another request
  await page.getByLabel("Email", { exact: true }).fill(`fsw2-${Date.now()}@example.com`);
  await forgot.click();
  await expect(sending).toBeVisible();
  await expect.poll(() => sent).toBe(2);
});
