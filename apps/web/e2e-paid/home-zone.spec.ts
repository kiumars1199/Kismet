// The account's time zone comes from the phone (Dec 25): it stayed New York for everyone, so alerts, the morning email and My bets were hours off.
import { expect, test, type Page } from "./fixtures";

test.use({ timezoneId: "Asia/Beirut" });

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

const saved = async (page: Page) => ((await (await page.request.get("/api/data")).json()) as { profile: { timezone: string } }).profile.timezone;

test("a new account in Beirut is on Beirut time; New York picked by hand in Settings stays", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, `zone-${Date.now()}@example.com`);
  await expect.poll(() => saved(page), { timeout: 30_000 }).toBe("Asia/Beirut");

  await page.goto("/settings");
  const pick = page.getByLabel("Time zone");
  await expect(pick).toHaveValue("Asia/Beirut", { timeout: 30_000 });
  await pick.selectOption("America/New_York");
  await expect.poll(() => saved(page), { timeout: 15_000 }).toBe("America/New_York");
  await page.reload();
  await expect(pick).toHaveValue("America/New_York", { timeout: 30_000 });
  await page.waitForTimeout(3_000);
  expect(await saved(page)).toBe("America/New_York");
});
