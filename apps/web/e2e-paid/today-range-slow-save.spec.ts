// "Today opens on" changed in Settings and Today tapped before the save was answered (Dec 28, a slow connection): Today opened from the copy
// fetched ahead, on the old range, and when the new page came the tab said 1.5–3x over the old range's list.
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/account");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  for (const box of await page.getByRole("checkbox").all()) if (!(await box.isChecked())) await box.check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

for (const wait of [200, 1_500]) test(`Today tapped while the save is on its way (${wait} ms): the new range, and its own bets`, async ({ page }) => {
  test.setTimeout(200_000);
  await signIn(page, `slow-pref-${wait}-${Date.now()}@example.com`);
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.route("**/api/data/**", async (r) => {
    if (r.request().method() === "GET") return r.continue();
    const answer = await r.fetch();
    await new Promise((done) => setTimeout(done, wait));
    await r.fulfill({ response: answer });
  });
  const opens = page.getByRole("radiogroup", { name: "Today opens on" }).or(page.getByRole("group", { name: "Today opens on" }));
  await opens.getByText("1.5–3x", { exact: true }).click();
  await page.waitForTimeout(100);
  await page.locator('nav[aria-label="Main"] a[href="/"]:visible').click();
  await expect(page.getByTestId("range-mid")).toHaveAttribute("aria-selected", "true", { timeout: 30_000 });
  // every payout on the list is in that range
  await expect.poll(async () => {
    const pays = [...(await page.getByRole("main").innerText()).matchAll(/pays (\d+(?:\.\d+)?)x/g)].map((m) => Number(m[1]));
    return pays.length > 0 && pays.every((x) => x >= 1.5 && x <= 3);
  }, { timeout: 30_000 }).toBe(true);
});
