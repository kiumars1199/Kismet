// Jan 2: the "Add to My bets" button's code is fetched after Check a bet is up (first load 156 to 150 kB). If that fetch fails (the
// connection drops, or the site is updated under an open tab) the button is left out and the result is shown all the same: without the
// guard the failure took the whole page down.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("the button's code cannot be fetched: the result still shows, nothing breaks", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `lazy-${Date.now()}` });
  let refused = 0;
  await page.route("**/_next/static/chunks/**", async (route) => {
    const res = await route.fetch();
    if ((await res.text()).includes("log-bet-upgrade-slot")) { refused++; return route.abort(); }   // the button's own chunk, whatever it is named
    await route.fulfill({ response: res });
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2_000);
  expect(refused).toBeGreaterThan(0);                      // the page did ask for it, and was refused
  await expect(page.getByTestId("chk-mult")).toBeVisible();   // and the result is still here
  await expect(page.getByRole("heading", { level: 1, name: "Check a bet" })).toBeVisible();
  expect(errors.filter((e) => !/ChunkLoadError|Loading chunk/.test(e))).toEqual([]);
});
