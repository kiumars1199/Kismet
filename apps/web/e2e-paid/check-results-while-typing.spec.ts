// Check a bet (Dec 24): results show while you type, as the parlay checker beside it does. The rows waited for a tap on Check.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("typing words shows the rows with no tap on Check, with one request", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `typing-a-${Date.now()}` });
  const searches: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/check/search")) searches.push(new URL(r.url()).searchParams.get("q") ?? ""); });
  await page.goto("/check");
  await expect(page.getByTestId("check-examples")).toBeVisible();
  const input = page.getByLabel("Bet link or words");
  await input.pressSequentially("colts", { delay: 60 });
  const rows = page.getByTestId("check-hits").locator("li");
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  expect(searches).toEqual(["colts"]);
  await expect(page.getByText("Looking it up…")).toHaveCount(0);

  // a row opens the bet; Back returns to the same rows
  await rows.filter({ hasText: "Polymarket" }).first().locator("button").click();
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });
  await page.goBack();
  await expect(rows.first()).toBeVisible();
  await expect(input).toHaveValue("colts");
  await page.waitForTimeout(600);
  expect(searches, "Back asked for nothing new").toEqual(["colts"]);
});

test("typing never takes away a result, never checks a link, and clearing the box clears the rows", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `typing-b-${Date.now()}` });
  const asked: string[] = [];
  page.on("request", (r) => { if (/\/api\/check(\/search)?(\?|$)/.test(r.url())) asked.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  await page.goto("/check");
  const input = page.getByLabel("Bet link or words");
  const rows = page.getByTestId("check-hits").locator("li");

  // a pasted link waits for Check: it would count toward Free's one check a day
  await input.fill("https://polymarket.com/event/nfl-ind-hou-2026-11-20");
  await page.waitForTimeout(800);
  expect(asked).toEqual([]);
  await expect(page.getByTestId("chk-score")).toHaveCount(0);

  await input.fill("colts");
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  await input.fill("");
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId("check-examples")).toBeVisible();

  await input.fill("colts");
  await rows.filter({ hasText: "Polymarket" }).first().locator("button").click();
  await expect(page.getByTestId("chk-score")).toBeVisible({ timeout: 30_000 });
  asked.length = 0;
  await input.fill("texans");
  await page.waitForTimeout(800);
  await expect(page.getByTestId("chk-score"), "the result being read is still there").toBeVisible();
  expect(asked.filter((a) => a.includes("search"))).toEqual([]);
  await page.getByRole("button", { name: "Check", exact: true }).click();   // Check still searches
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
});

test("Back and refresh bring the search back: the words are in the address", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `typing-c-${Date.now()}` });
  await page.goto("/check");
  const input = page.getByLabel("Bet link or words");
  const rows = page.getByTestId("check-hits").locator("li");
  await input.pressSequentially("colts", { delay: 40 });
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/check\?find=colts$/);
  const first = await rows.first().innerText();

  // leave for another page (what a signed-out tap on a Kalshi row does), then Back
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Create your free account" })).toBeVisible();
  await page.goBack();
  await expect(input).toHaveValue("colts");
  await expect(rows.first()).toHaveText(first, { useInnerText: true, timeout: 15_000 });

  await page.reload();
  await expect(input).toHaveValue("colts");
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });

  await input.fill("");
  await expect(rows).toHaveCount(0);
  await expect(page).toHaveURL(/\/check$/);
  await page.reload();
  await expect(input).toHaveValue("");
  await expect(page.getByTestId("check-examples")).toBeVisible();
});
