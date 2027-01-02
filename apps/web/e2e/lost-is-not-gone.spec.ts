// Dec 25: no answer from the server was said as a fact about the bets. A parlay link whose lookup failed lost that bet and said it "isn't
// open any more"; the topic picker said "none open" under every sport.
import { expect, test } from "@playwright/test";

type Row = { market: { id: string; event_id: string }; side: { side_index: number } };

test("a parlay link with a lookup that failed keeps the bet, says it didn't load, and gets it on Try again", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const all = (await (await page.request.get("/api/markets?limit=60&sort=edge")).json()).rows as Row[];
  const refs = all.filter((r, i) => all.findIndex((x) => x.market.event_id === r.market.event_id) === i).slice(0, 3).map((r) => `${r.market.id}:${r.side.side_index}`);
  const bad = refs[1]!.split(":")[0]!;
  let down = true;
  await page.route("**/api/check/leg", (r) => (down && r.request().postData()!.includes(`"${bad}"`) ? r.fulfill({ status: 503, json: { error: "busy" } }) : r.continue()));
  await page.goto(`/check/combo?legs=${encodeURIComponent([...refs, "nothing-like-this:0"].join(","))}`);
  const note = page.getByTestId("combo-note"), legs = page.getByTestId("combo-leg");
  await expect(legs).toHaveCount(2);
  await expect(note).toHaveText("Some bets in that link aren't open any more. 1 bet in that link didn't load. Try again");
  await expect.poll(() => new URL(page.url()).searchParams.get("legs")).toContain(bad);   // a reload asks for it again
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await note.getByRole("button", { name: "Try again" }).click();   // still down
  await expect(note).toContainText("1 bet in that link didn't load.");
  down = false;
  await note.getByRole("button", { name: "Try again" }).click();
  await expect(legs).toHaveCount(3);
  await expect(note).not.toContainText("didn't load");
});

// Dec 31: the check starts by itself, and cleared the note: a friend's three bets opened as two, with a smaller payout and no word of the third.
test("a parlay link with a closed bet still says so once the payout is in", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const all = (await (await page.request.get("/api/markets?limit=60&sort=edge")).json()).rows as Row[];
  const refs = all.filter((r, i) => all.findIndex((x) => x.market.event_id === r.market.event_id) === i).slice(0, 2).map((r) => `${r.market.id}:${r.side.side_index}`);
  await page.goto(`/check/combo?legs=${encodeURIComponent([...refs, "nothing-like-this:0"].join(","))}`);
  await expect(page.getByTestId("combo-mult")).toHaveText(/^[\d,]+\.\d\dx$/);
  await expect(page.getByTestId("combo-note")).toHaveText("Some bets in that link aren't open any more.");
  await page.getByRole("button", { name: /^Remove / }).first().click();   // the parlay is theirs now: the line about the link goes
  await expect(page.getByTestId("combo-note")).not.toContainText("in that link");
});

test("a parlay link whose bets have all closed says none are open", async ({ page }) => {
  await page.goto("/check/combo?legs=nothing-like-this:0,nor-like-this:1");
  await expect(page.getByTestId("combo-note")).toHaveText("None of the bets in that link are open any more.");
});

test("the topic picker never says none open when the counts didn't load", async ({ page }) => {
  await page.route("**/api/meta**", (r) => r.fulfill({ status: 503, json: { error: "busy" } }));
  const asked = page.waitForResponse("**/api/meta**");
  await page.goto("/settings");
  await asked;
  const nba = page.getByRole("button", { name: "NBA", exact: true });
  await expect(nba).toBeEnabled();
  await page.waitForTimeout(500);
  await expect(page.getByText("none open")).toHaveCount(0);
});
