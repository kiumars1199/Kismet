// Parlay checker search (Dec 24): typed words followed at once by Add ran the search twice (Add's, then the one typing had queued
// 150 ms after the last letter). Closing the list in between did not stop the second: the list opened again by itself, 10 times out of 10.
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });

for (const how of ["Escape", "a tap outside"] as const) {
  test(`type, Add at once, close the list with ${how}: it stays closed`, async ({ page }) => {
    await page.goto("/check/combo");
    await expect(page.locator("[data-combo-pending]")).toHaveCount(0, { timeout: 20_000 });
    const input = page.getByLabel("Add a bet by link or words");
    const hits = page.getByTestId("combo-hits");
    for (let run = 0; run < 3; run++) {
      await input.fill("");
      await page.waitForTimeout(250);
      await input.fill("Denmark");
      await page.getByRole("button", { name: "Add", exact: true }).click();   // well inside the 150 ms after typing
      await expect(hits).toBeVisible({ timeout: 20_000 });
      if (how === "Escape") await page.keyboard.press("Escape");
      else await page.getByRole("heading", { name: "Parlay checker" }).click();
      await expect(hits).toHaveCount(0);
      await page.waitForTimeout(700);   // past the queued search and its answer
      await expect(hits, `run ${run + 1}: the list came back by itself`).toHaveCount(0);
    }
  });
}

test("typing alone still shows results, and one search is asked for typed words followed by Add", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/check/search")) asked.push(new URL(r.url()).searchParams.get("q") ?? ""); });
  await page.goto("/check/combo");
  await expect(page.locator("[data-combo-pending]")).toHaveCount(0, { timeout: 20_000 });
  const input = page.getByLabel("Add a bet by link or words");
  const hits = page.getByTestId("combo-hits");
  await input.fill("Denmark");
  await expect(hits).toBeVisible({ timeout: 20_000 });   // no tap on Add
  expect(asked).toEqual(["Denmark"]);

  await page.keyboard.press("Escape");
  await input.fill("");
  await page.waitForTimeout(250);
  asked.length = 0;
  await input.fill("Denmark");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(hits).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(600);
  expect(asked, "Add asked; the search queued by typing did not ask again").toEqual(["Denmark"]);
  await expect(hits).toBeVisible();   // and the list the visitor is reading is not touched
});

test("Escape in the very moment the list appears closes it (it was ignored: the page started listening a beat later, Dec 25)", async ({ page }) => {
  await page.addInitScript(() => {
    let done = false;
    new MutationObserver(() => {
      if (done || !document.querySelector("[data-testid=combo-hits]")) return;
      done = true;
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      document.documentElement.dataset.escaped = "1";
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/check/combo");
  await expect(page.locator("[data-combo-pending]")).toHaveCount(0, { timeout: 20_000 });
  await page.getByLabel("Add a bet by link or words").fill("Denmark");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator("html[data-escaped]")).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByTestId("combo-hits")).toHaveCount(0);
});
