// Dec 24: a shared parlay's link pasted back into Kismet said "That Kismet link doesn't go to a bet".
import { expect, test, type Page } from "@playwright/test";
import { asFree } from "./as-free";

type Row = { market: { id: string; event_id: string }; side: { side_index: number } };
async function refs(page: Page, n: number): Promise<string[]> {
  const all = (await (await page.request.get("/api/markets?limit=60&sort=edge")).json()).rows as Row[];
  return all.filter((r, i) => all.findIndex((x) => x.market.event_id === r.market.event_id) === i).slice(0, n).map((r) => `${r.market.id}:${r.side.side_index}`);
}
const link = (legs: string[]) => `https://kismetodds.com/check/combo?${new URLSearchParams({ legs: legs.join(","), check: "1" })}`;
const legs = (page: Page) => page.getByTestId("combo-leg");
const paste = (page: Page, sel: string, text: string) => page.locator(sel).evaluate((el, t) => {
  const d = new DataTransfer(); d.setData("text", t); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
}, text);

test("Parlay checker: the bets of a pasted parlay join the ones already there", async ({ page }) => {
  const r = await refs(page, 3);
  await page.goto(`/check/combo?legs=${encodeURIComponent(r[0]!)}`);
  await expect(legs(page)).toHaveCount(1);
  await paste(page, "#combo-q", link(r));   // the first is there already
  await expect(legs(page)).toHaveCount(3);
  await expect(page.locator("#combo-q")).toHaveValue("");
  await paste(page, "#combo-q", link(r));
  await expect(page.getByTestId("combo-note")).toHaveText("Those bets are already in your parlay.");
  await paste(page, "#combo-q", link([...r, "nothing-like-this:0"]));
  await expect(page.getByTestId("combo-note")).toHaveText("We couldn't find open bets at that link.");
  await expect(legs(page)).toHaveCount(3);
});

test("Parlay checker on Free: as many as the plan holds, and it says so", async ({ page }) => {
  await asFree(page);
  const r = await refs(page, 5);
  const me = page.waitForResponse("**/api/me");
  await page.goto("/check/combo");
  await me; await page.waitForTimeout(300);   // before the plan is known all five show, and the page says to remove some, as with an opened link
  await page.locator("#combo-q").fill(link(r));   // typed, then Enter
  await page.locator("#combo-q").press("Enter");
  await expect(legs(page)).toHaveCount(3);
  await expect(page.getByTestId("combo-note")).toContainText("3 bets");
});

test("Check a bet and the header search open a pasted parlay in the Parlay checker", async ({ page }) => {
  const r = await refs(page, 3);
  await page.goto("/check");
  await page.locator("#check-q").fill(link(r.slice(0, 2)));
  await page.locator("#check-q").press("Enter");
  await expect(page).toHaveURL(/\/check\/combo\?/);
  await expect(legs(page)).toHaveCount(2);
  // already on that page: the header search still opens the new one
  const box = page.getByRole("combobox").first();
  await box.fill(link(r));
  await box.press("Enter");
  await expect(legs(page)).toHaveCount(3);
});
