// Today on Free, at a phone's width (Dec 23): tapping a sport chip pushed the range tabs and the chips themselves down about 150 px and left
// that much blank space under the title, because the heading reserved the height of an answer ("No open bets in Golf right now") that a
// sport with open bets never gets (components/screener/headingReserve.ts). A topic with nothing open still gets the height on the tap.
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

const tabsTop = (page: Page) => page.getByTestId("range-safer").evaluate((el) => Math.round(el.getBoundingClientRect().top));

test("Free at 440 px: a sport chip leaves the range tabs where they are, before and after its answer", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `no-jump-${Date.now()}@example.com`);
  await page.goto("/?ven=kalshi");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("bets-subline")).toContainText("on Free");
  const chips = page.getByRole("group", { name: "Sport" });
  const names = (await chips.getByRole("button").allInnerTexts()).filter((t) => t !== "All sports" && t !== "More" && !t.startsWith("Your topics"));
  expect(names.length, "the fixture offers sports to pick").toBeGreaterThan(1);
  const before = await tabsTop(page);

  for (const name of names.slice(0, 3)) {
    await chips.getByRole("button", { name, exact: true }).click();
    expect(await tabsTop(page), `${name}: on the tap`).toBe(before);
    await expect(chips.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("bets-list")).not.toHaveAttribute("aria-busy", "true");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today");
    expect(await tabsTop(page), `${name}: after its answer`).toBe(before);
  }
  await chips.getByRole("button", { name: "All sports", exact: true }).click();
  await expect(page.getByTestId("bets-list")).not.toHaveAttribute("aria-busy", "true");
  expect(await tabsTop(page), "back on All sports").toBe(before);
});

test("Free at 440 px: a topic with nothing open still gets its room on the tap, so its answer moves nothing", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await signIn(page, `no-jump-empty-${Date.now()}@example.com`);
  await page.goto("/?ven=kalshi");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("chip-more").click();
  await page.getByTestId("more-sports.golf").click();   // the fixture has no golf
  const onTap = await tabsTop(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^No open bets in Golf right now/);
  await page.waitForLoadState("networkidle");
  expect(await tabsTop(page), "the answer landed in the room held for it").toBe(onTap);
});
