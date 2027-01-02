// Dec 29: a bet that closed while the parlay was on screen stayed in it, and the parlay went on showing what it pays. On the Parlay page a
// closed bet also left without a word: only the tray, which that page doesn't show, said so.
import { expect, test, type Page } from "@playwright/test";

const SCAN_S = 1_794_873_437;
const leg = (id: string, name: string, closes_at: number) => ({
  market_id: id, event_id: `e${id}`, side_index: 0, question: `${name} vs. Other`, outcome: name, event: `${name} vs. Other`,
  url: "https://polymarket.com", ask: 0.8, q: 0.85, q_low: 0.83, fee: 0.01, closes_at,
});
/** Three picked bets; the first closes ten minutes from now. */
async function open(page: Page, path: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date(SCAN_S * 1000) });
  await page.clock.resume();
  await page.addInitScript((legs) => localStorage.setItem("me-combo-v1", JSON.stringify({ state: { legs }, version: 0 })),
    [leg("a", "Alpha", SCAN_S + 600), leg("b", "Beta", SCAN_S + 86_400), leg("c", "Gamma", SCAN_S + 86_400)]);
  await page.goto(path);
  // Every file has arrived before the clock jumps: a script file on its way for "5 minutes" is given up on (after 2), and the page
  // then says "This page didn't finish loading". That failed 1 run in 13 (Dec 29).
  await page.waitForLoadState("networkidle");
}

test("a picked bet that closes while the page is open leaves the parlay, with a note", async ({ page }) => {
  await open(page, "/");
  const tray = page.getByTestId("combo-tray");
  await expect(tray).toContainText("Your parlay · 3 bets");
  await page.clock.fastForward(5 * 60_000);
  await expect(tray).toContainText("Your parlay · 3 bets");   // still open: it stays
  await page.clock.fastForward(6 * 60_000);
  await expect(tray).toContainText("Your parlay · 2 bets");
  await expect(page.getByTestId("combo-dropped")).toHaveText("One bet left your parlay because it closed.");
});

test("the Parlay page says so too, and the note goes with OK", async ({ page }) => {
  await open(page, "/combos");
  await expect(page.getByRole("heading", { name: "Your parlay · 3 bets" })).toBeVisible();
  await page.clock.fastForward(11 * 60_000);
  await expect(page.getByRole("heading", { name: "Your parlay · 2 bets" })).toBeVisible();
  const note = page.getByTestId("combo-dropped");
  await expect(note).toContainText("One bet left your parlay because it closed.");
  await expect(note).not.toContainText("empty");
  await note.getByRole("button", { name: "OK" }).click();
  await expect(note).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your parlay · 2 bets" })).toBeVisible();
});
