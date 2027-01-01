// S1 (docs/12, updated by T-70 / docs/13, UI v2): land on / → Best bets cards → "All markets" (footer, UI v2: off the
// tab bar) → /markets shows rows and a freshness pill. The old landing lives at /about ("How it works" in header and footer).
import { expect, test } from "@playwright/test";

test("S1 / is Best bets → All markets rows + freshness pill", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Today");
  await expect(page.locator("[data-row]").first()).toBeVisible();
  await page.getByRole("contentinfo").getByRole("navigation", { name: "More" }).getByRole("link", { name: "All bets" }).click();
  await expect(page).toHaveURL(/\/markets\?ven=kalshi$/);   // opens on Kalshi, as Today does (nav.ts linkTo)
  await expect(page.getByTestId("kalshi-row").first()).toBeVisible();
  await page.getByTestId("venue-chips").getByRole("button", { name: "All", exact: true }).click();
  await expect(page).toHaveURL(/\/markets$/);
  await expect(page.getByTestId("venue-note")).toBeVisible();   // says whose bets these are
  await expect(page.locator("[data-row]").first()).toBeVisible();
  await expect(page.getByTestId("freshness")).toBeVisible();
  await expect(page.getByText(/bets? match/)).toBeVisible();
});

test("S1 /about (How it works), linked from the footer; /flags redirects to /", async ({ page }) => {
  await page.goto("/markets");
  await page.getByRole("contentinfo").getByRole("link", { name: "How it works" }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How it works");
  await page.goto("/flags?t=weather");
  await expect(page).toHaveURL(/\/\?t=weather$/);
});

test("UI v2: /kalshi is gone, a permanent redirect to Best bets", async ({ page }) => {
  const r = await page.request.get("/kalshi", { maxRedirects: 0 });
  expect(r.status()).toBe(308);
  expect(r.headers()["location"]).toBe("/");
  await page.goto("/kalshi");
  await expect(page).toHaveURL(/\/$/);
});

// docs/19 P1: demo mode has no signed-out state, so / stays Best bets (above). UI v2: /bets is My bets, and an old Best bets
// link with a query (/bets?t=…) lands on Best bets at / with the same query.
test("S1 an old /bets?… Best bets link opens Best bets at /", async ({ page }) => {
  await page.goto("/bets?t=weather");
  await expect(page).toHaveURL(/\/\?t=weather$/);
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("My bets");   // Best bets (its h1 is "Best bets", or the topic's empty message)
  await expect(page.locator("[data-row]").first()).toBeVisible();
});
