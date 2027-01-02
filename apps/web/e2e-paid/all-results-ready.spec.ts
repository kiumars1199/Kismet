// Dec 24: the full results list was made again for every visitor (1 to 1.7 s). It is ready-made now, so the copy everyone shares must never
// hold a paid plan's exact curves (RT3-01), whoever opened it last. A rounded curve has 10 points; an exact one has more.
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

const longest = (html: string) => Math.max(...[...html.replaceAll('\\"', '"').matchAll(/"points":\[(.*?)\]/g)].map((m) => m[1]!.split('"win_prob"').length - 1));

async function pro(page: Page) {
  const email = `all-results-${Date.now()}@example.com`;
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
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);
}

test("the full results list is ready-made, with rounded curves for visitors and exact ones for Pro only", async ({ page, request }) => {
  test.setTimeout(240_000);
  const first = await request.get("/results/all");
  // a page kept for everyone (MISS: another test here just saved a setting, which drops it); one built per visit has no such header
  expect(first.headers()["x-nextjs-cache"]).toMatch(/HIT|STALE|MISS/);
  expect(first.headers()["cache-control"]).toContain("s-maxage");
  expect(longest(await first.text())).toBe(10);

  await pro(page);
  const mine = await page.request.get("/results/all");
  expect(mine.headers()["x-nextjs-cache"]).toBeUndefined();
  expect(mine.headers()["cache-control"]).toMatch(/no-store|private/);
  expect(longest(await mine.text())).toBeGreaterThan(10);

  // after a paying member's visit, the shared copy is still the rounded one
  expect(longest(await (await request.get("/results/all")).text())).toBe(10);

  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/results/all");
  await expect(page.getByRole("heading", { name: "How bets have done" })).toBeVisible();
  await expect(page.getByRole("link", { name: "My bets" }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
