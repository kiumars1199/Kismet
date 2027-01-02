// Dec 23: on a slow connection an alert switch, a star or a delete looked dead until the server answered, and a second tap made a second alert.
// Now the tap shows at once and one alert is made. Every save below takes 1.5 s to answer.
import { expectPlanActive } from "./checkout";
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/pricing");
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
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/pricing$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

test("slow connection: the alert switch turns on at the tap, two taps make one alert, deleting one is instant", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `instant-${Date.now()}@example.com`);
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);
  await page.goto("/alerts");
  const presets = page.getByTestId("alert-presets");
  const first = presets.getByRole("switch").first();
  await expect(first).toBeEnabled({ timeout: 30_000 });
  await expect(first).toHaveAttribute("aria-checked", "false");
  await page.waitForLoadState("networkidle");
  type Rule = { id: string };
  const rules = async () => (await (await page.request.get("/api/data")).json()).alert_rules as Rule[];
  const before = (await rules()).length;

  let posts = 0;
  await page.route("**/api/data/alert_rules**", async (r) => {
    if (r.request().method() === "POST") posts++;
    await new Promise((d) => setTimeout(d, 1_500));
    await r.continue();
  });
  await first.click();
  await expect(first).toHaveAttribute("aria-checked", "true", { timeout: 700 });   // before the server answers
  await first.click();   // a second tap while it is being saved
  await expect.poll(async () => (await rules()).length, { timeout: 15_000 }).toBe(before + 1);
  await page.waitForTimeout(500);
  expect(posts).toBe(1);
  await first.click();   // and off again: at once
  await expect(first).toHaveAttribute("aria-checked", "false", { timeout: 700 });

  // New alert: a double tap on Create makes one
  await page.getByRole("button", { name: "New alert" }).click();
  const dialog = page.getByRole("dialog", { name: "New alert" });
  await dialog.getByRole("button", { name: "Create alert" }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  await expect(dialog).toBeHidden({ timeout: 10_000 });
  expect(posts).toBe(2);
  expect(await rules()).toHaveLength(before + 2);

  page.on("dialog", (d) => void d.accept());
  const del = page.getByRole("button", { name: "Delete", exact: true });
  await expect(del).toHaveCount(1);
  await del.click();
  await expect(del).toHaveCount(0, { timeout: 700 });
  await expect.poll(async () => (await rules()).length, { timeout: 15_000 }).toBe(before + 1);
});
