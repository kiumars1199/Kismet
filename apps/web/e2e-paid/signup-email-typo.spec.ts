// Sign-up (Dec 24): an address with a slip in it (gmial.com) was sent as typed and the confirmation went nowhere. The form asks once.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true });

test("sign-up at 440 px: a slip in the address is caught before anything is sent, one tap fixes it, and the account is made for the right address", async ({ page }) => {
  const id = `typo-${Date.now()}`;
  const posts: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/api/auth/")) posts.push(r.postData() ?? ""); });
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(`${id}@gmial.com`);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).tap();

  const fix = page.getByTestId("email-typo-fix");
  await expect(fix).toHaveText(`${id}@gmail.com`);
  expect(posts).toEqual([]);
  expect((await fix.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
  // the button is still on screen to press again
  await expect(page.getByRole("button", { name: "Create account" })).toBeInViewport();

  await fix.tap();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(`${id}@gmail.com`);
  await expect(page.getByTestId("email-typo")).toHaveCount(0);
  await page.getByRole("button", { name: "Create account" }).tap();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByRole("status").first()).toContainText(`${id}@gmail.com`);
  expect(posts.length).toBe(1);
  expect(posts[0]).toContain(`${id}@gmail.com`);
});

test("an unusual address that is right: the second press sends it as typed", async ({ page }) => {
  const email = `keep-${Date.now()}@gmial.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).tap();
  await expect(page.getByTestId("email-typo")).toBeVisible();
  await page.getByRole("button", { name: "Create account" }).tap();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByRole("status").first()).toContainText(email);
});
