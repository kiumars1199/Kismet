// With no connection, a tap on most links replaced Kismet with the browser's "no internet" page (Dec 28): the open page and anything
// typed into it were gone. Now the page stays and one line says why nothing opened.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("sign-up half filled, connection gone, tap a footer link: the page and the typed address stay, and it says You're offline", async ({ page, context }) => {
  await page.goto("/signup");
  const email = page.getByLabel("Email", { exact: true });
  await email.fill("someone@example.com");
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await page.getByRole("contentinfo").getByRole("link", { name: "Refunds" }).click();
  await expect(page.getByTestId("offline-tap")).toHaveText("You're offline. Try that again when you're back online.");
  await page.waitForTimeout(1_500);
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole("heading", { level: 1, name: "Create your free account" })).toBeVisible();
  await expect(email).toHaveValue("someone@example.com");

  // back online: the line goes, and the same tap opens the page
  await context.setOffline(false);
  await expect(page.getByTestId("offline-tap")).toHaveCount(0);
  await page.getByRole("contentinfo").getByRole("link", { name: "Refunds" }).click();
  await expect(page).toHaveURL(/\/refunds$/, { timeout: 30_000 });
});

for (const [at, name] of [["/", "Pricing"], ["/pricing", "Log in"], ["/about", "Check a bet"]] as const) {
  test(`offline on ${at}: tapping ${name} keeps the page`, async ({ page, context }) => {
    await page.goto(at);
    const h1 = await page.getByRole("heading", { level: 1 }).first().textContent();
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await page.getByRole("link", { name, exact: true }).first().click();
    await expect(page.getByTestId("offline-tap")).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(new URL(page.url()).pathname).toBe(at);
    await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(h1!);
  });
}

test("online: links open as before and nothing is said", async ({ page }) => {
  await page.goto("/");
  await page.locator('nav[aria-label="Main"].fixed').getByRole("link", { name: "Pricing" }).click();
  await expect(page).toHaveURL(/\/pricing$/, { timeout: 30_000 });
  await expect(page.getByTestId("offline-tap")).toHaveCount(0);
});

test("offline, Continue with Google on Sign up: the page stays and says You're offline", async ({ page, context }) => {
  await page.goto("/signup");
  await page.waitForLoadState("networkidle");
  const google = page.getByRole("button", { name: /Google/ });
  test.skip(!(await google.count()), "Google sign-in is off in this build");
  await page.getByRole("checkbox").check();
  await context.setOffline(true);
  await google.click();
  await expect(page.getByTestId("offline-tap")).toBeVisible();
  await page.waitForTimeout(1_500);
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole("heading", { level: 1, name: "Create your free account" })).toBeVisible();
});
