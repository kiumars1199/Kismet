// The set-new-password page, before its scripts arrive (a slow phone): the keyboard's "Go" sent the one-box form by the browser itself,
// the page loaded again and the password just typed was gone (Jan 1).
import { expect, test, type Page } from "./fixtures";

const inbox = async (page: Page, email: string) =>
  ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string | null }).url;
const me = async (page: Page) => (await (await page.request.get("/api/me")).json()) as { user: { email: string } | null };

test.use({ viewport: { width: 440, height: 956 } });

test("Go pressed before the scripts: nothing reloads and the password stays; once they arrive it is saved, once", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `reset-go-${Date.now()}@example.com`;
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
  let loads = 0;
  page.on("load", () => { loads++; });
  const saves: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname.startsWith("/api/auth/")) saves.push(r.url()); });
  const posts: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === "/reset-password") posts.push(r.url()); });
  await box.press("Enter");
  await page.waitForTimeout(1_000);
  expect(posts).toEqual([]);
  await expect(box).toHaveValue("second password 2");
  release();
  // Jan 2: that Enter is kept now, like a tap on the button: the password is saved once the scripts are here, with no second press
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible({ timeout: 45_000 });
  expect(saves).toHaveLength(1);
  expect(loads).toBeLessThanOrEqual(1);   // the held page's own load, nothing more
});

test("Go pressed early, then the password edited: nothing is saved behind their back", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `reset-go-edit-${Date.now()}@example.com`;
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

  let release: () => void = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route("**/_next/static/chunks/**", async (route) => { await held; await route.continue(); });
  await page.goto("/reset-password", { waitUntil: "commit" });
  const box = page.getByLabel("New password", { exact: true });
  await box.fill("second password 2");
  const saves: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname.startsWith("/api/auth/")) saves.push(r.url()); });
  await box.press("Enter");
  await box.pressSequentially(" and more");          // nothing seemed to happen, so they went on typing
  release();
  await expect(page.getByRole("button", { name: "Save new password" })).toHaveAttribute("type", "submit", { timeout: 45_000 });
  await page.waitForTimeout(1_500);
  expect(saves).toEqual([]);                            // the half-made password was not saved
  await expect(box).toHaveValue("second password 2 and more");
  await box.press("Enter");                             // their own press, now that they are done
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible({ timeout: 30_000 });
  expect(saves).toHaveLength(1);
});
