// Dec 25: the sign-in ended with Kismet still open. The list, an open bet and the Parlay search blamed the connection; they say it and offer Log in.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true, isMobile: true });
const refuse = (page: Page, url: string) => page.route(url, (r) => r.fulfill({ status: 401, contentType: "application/json", body: '{"error":"Sign in first"}' }));
const says = async (page: Page, next: RegExp) => {
  const note = page.getByTestId("signed-out");
  await expect(note.getByText("You're signed out.")).toBeVisible();
  await expect(page.getByText(/check your connection/i)).toHaveCount(0);
  expect(decodeURIComponent((await note.getByRole("link", { name: "Log in" }).getAttribute("href"))!)).toMatch(next);
};

test("the list on Today", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await refuse(page, "**/api/flags**");
  await page.getByText("Soccer", { exact: true }).first().tap();   // a sport: the payout ranges are fetched ahead, so a tap on one asks for nothing
  await says(page, /^\/login\?next=\/\?t=sports\.soccer/);
});

test("an open bet", async ({ page }) => {
  await refuse(page, "**/api/markets/*");
  await page.goto("/?m=6417673");
  await says(page, /next=\/\?m=6417673$/);
});

test("the Parlay search", async ({ page }) => {
  await page.goto("/combos");
  await page.waitForLoadState("networkidle");
  await refuse(page, "**/api/parlay/search*");
  await page.getByPlaceholder("Search a team or game").fill("texans");
  await says(page, /next=\/combos$/);
});
