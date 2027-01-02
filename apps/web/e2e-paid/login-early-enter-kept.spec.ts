// Jan 2, slow phone: Enter (the keyboard's "Go") in the password box before the page's code had arrived did nothing: no "One moment…",
// nothing sent later. A tap on "Log in" in the same moment was kept. Enter now does what that tap does.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });
const hold = async (page: Page) => {
  let release: () => void = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route("**/_next/static/chunks/**", async (route) => { await held; await route.continue(); });
  return () => release();
};

test("Log in: Enter before the code says 'One moment…', loads nothing, and the form is sent once when the code arrives", async ({ page }) => {
  test.setTimeout(120_000);
  const release = await hold(page);
  await page.goto("/login", { waitUntil: "commit" });
  await page.getByLabel("Email", { exact: true }).fill("nobody-early-enter@example.com");
  const pw = page.locator("input").and(page.getByLabel("Password", { exact: true }));
  await pw.fill("not the password 1");
  let loads = 0;
  page.on("load", () => { loads++; });
  const posts: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST") posts.push(new URL(r.url()).pathname); });
  await pw.press("Enter");
  await expect(page.getByTestId("early-send-wait")).toBeVisible();
  await expect(page).toHaveURL(/#sending$/);
  await expect(pw).toHaveValue("not the password 1");
  expect(posts).toEqual([]);
  release();
  await expect(page.getByText("Wrong email or password.")).toBeVisible({ timeout: 45_000 });   // sent, and answered
  expect(posts.filter((p) => p.startsWith("/api/auth/"))).toHaveLength(1);
  expect(loads).toBeLessThanOrEqual(1);   // the held page's own load, nothing more
  await expect(page).not.toHaveURL(/#/);
});

test("Email link tab: Enter before the code presses that tab's own button", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `early-enter-link-${Date.now()}@example.com`;
  const release = await hold(page);
  await page.goto("/login?error=link", { waitUntil: "commit" });
  const box = page.getByLabel("Email", { exact: true });
  await box.fill(email);
  await page.getByRole("checkbox").check();
  await box.press("Enter");
  await expect(page).toHaveURL(/#email-link-sending$/);
  await expect(page.getByTestId("early-send-wait")).toBeVisible();
  release();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 45_000 });
});

test("with the code: Enter logs in as before, and the early stand-ins are gone", async ({ page }) => {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-enter]")).toHaveCount(0);
  await page.getByLabel("Email", { exact: true }).fill("nobody-enter@example.com");
  const pw = page.locator("input").and(page.getByLabel("Password", { exact: true }));
  await pw.fill("not the password 1");
  await pw.press("Enter");
  await expect(page.getByText("Wrong email or password.")).toBeVisible({ timeout: 30_000 });
});
