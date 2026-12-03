// F9 follow-up: a signed-out visitor can pick a state. "Check your state" opens the public /state page (no sign-up
// wall; /settings is account-only), and after picking NV the visitor is back where they were with NV's status.
import { expect, test } from "@playwright/test";
import { openFirst } from "./ice";

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`signed out at ${size.width}: Check your state → pick NV → the note shows Nevada, no sign-up`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/?us=0&g=0&ps=50");
    const d = await openFirst(page, "us");   // v2: the state note sits above the bet button, in the bet detail
    const note = d.locator('[data-testid="venue-availability"]:has(+ [data-testid="venue-button"])').first();
    await expect(note).toHaveText("Check your state");
    await expect(note.getByRole("link")).toHaveAttribute("href", /^\/state\?next=%2F/);   // a real <a href>: works before hydration too
    await note.getByRole("link").click();
    await expect(page).toHaveURL(/\/state\?next=/, { timeout: 30_000 });   // next dev compiles /state on this first hit
    await expect(page).not.toHaveURL(/signup|login|settings/);
    await page.getByTestId("state-select").selectOption("NV");
    await expect(page).toHaveURL(/\/\?us=0&g=0&ps=50&m=\d+/, { timeout: 15_000 });   // back in the same bet detail
    await expect(note).toHaveText("Polymarket US: not available in Nevada");
    await expect(note).toHaveAttribute("data-status", "restricted");
  });
}

test("/state refuses an off-site next and still works on its own", async ({ page }) => {
  await page.goto("/state?next=//evil.example");
  await page.getByTestId("state-select").selectOption("TX");
  await expect(page.getByTestId("state-select")).toHaveValue("TX");
  // the off-site next is ignored: the page stays on /state on this site, and its Back link goes home
  await expect.poll(() => new URL(page.url()).pathname).toBe("/state");
  await expect(page.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/");
});

test("the server-rendered StateLink on the bet page returns to that page, not /index (no JS)", async ({ request }) => {
  const { rows } = await (await request.get("/api/flags?us=0&ps=200&g=0")).json();
  const id = rows.find((r: { market: { us: unknown } }) => r.market.us)!.market.id;
  const html = await (await request.get(`/m/${id}`)).text();
  const hrefs = [...html.matchAll(/<a[^>]*data-testid="state-link"[^>]*>/g)].map((m) => /href="([^"]+)"/.exec(m[0])![1]!.replace(/&amp;/g, "&"));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const h of hrefs) expect(h).toBe(`/state?next=${encodeURIComponent(`/m/${id}`)}`);
});
