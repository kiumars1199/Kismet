// Jan 2, slow phone: "Save new password" tapped before the page's scripts had arrived. The tap is kept and made again when they come, but it
// landed while the button was still the plain one: nothing was sent and nothing said so. The person waited on a form that had done nothing.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const inbox = async (page: Page, email: string) =>
  ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string | null }).url;
const me = async (page: Page) => (await (await page.request.get("/api/me")).json()) as { user: { email: string } | null };

test("Save tapped before the scripts: the tap is not lost, and the password is saved once they arrive, with no second tap", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `reset-early-save-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("first password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  await page.goto((await inbox(page, email))!);
  await expect(page).toHaveURL(/\/onboarding/);
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect.poll(async () => (await me(page)).user).toBeNull();
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await Promise.all([page.waitForResponse("**/api/auth/reset"), page.getByRole("button", { name: "Forgot password?" }).click()]);
  await page.goto((await inbox(page, email))!);
  await expect(page).toHaveURL(/\/reset-password$/);

  // the same page again, with its scripts held back
  let release: () => void = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route("**/_next/static/chunks/**", async (route) => { await held; await route.continue(); });
  await page.goto("/reset-password", { waitUntil: "commit" });
  const box = page.getByLabel("New password", { exact: true });
  await box.fill("second password 2");
  const saves: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/auth/password/update") saves.push(r.url()); });
  await page.getByRole("button", { name: "Save new password" }).click({ noWaitAfter: true });
  await page.waitForTimeout(800);
  expect(saves).toEqual([]);                         // nothing can be sent yet
  await expect(box).toHaveValue("second password 2");
  release();
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible({ timeout: 45_000 });   // no second tap
  expect(saves.length).toBe(1);                      // and sent once
});
