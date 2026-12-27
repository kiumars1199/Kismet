// The homepage's one button on a slow connection (Dec 27). The tap showed nothing until the next page had loaded: 8 s in a test at 4 s a
// request, long enough to tap again or leave. Now the next page's shape is up right after the tap. On a fast connection the page was
// fetched ahead and nothing extra is shown.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("slow connection: a tap on \"See today's bets, free\" shows the page opening at once, then the sign-up page", async ({ page }) => {
  // every fetch of the sign-up page by the site's own code (ahead of time, and on the tap) takes 3 s; the first page itself is not slowed
  await page.route(/\/signup(\?|$)/, async (route) => {
    if (route.request().resourceType() === "document") return route.continue();
    await new Promise((r) => setTimeout(r, 3_000));
    await route.continue().catch(() => {});
  });
  await page.goto("/");
  const cta = page.getByTestId("landing-cta");
  await expect(cta).toBeVisible();
  await page.waitForTimeout(1_000);   // the page's code is running; the sign-up page is still on its way
  await cta.click({ noWaitAfter: true });
  const opening = page.getByTestId("opening");
  await expect(opening).toBeVisible({ timeout: 1_000 });
  const box = (await opening.boundingBox())!;
  expect(box.y, "under the header, which stays usable").toBeGreaterThan(40);
  await expect(page).toHaveURL(/\/signup$/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Create your free account" })).toBeVisible();
  await expect(opening).toHaveCount(0);
});

test("fast connection: the sign-up page was fetched ahead, and the tap opens it with nothing in between", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  let shown = false;
  await page.exposeFunction("sawOpening", () => { shown = true; });
  await page.evaluate(() => new MutationObserver(() => { if (document.querySelector("[data-testid=opening]")) (window as unknown as { sawOpening: () => void }).sawOpening(); }).observe(document.body, { childList: true, subtree: true }));
  await page.getByTestId("landing-cta").click();
  await expect(page.getByRole("heading", { level: 1, name: "Create your free account" })).toBeVisible();
  await page.waitForTimeout(300);
  expect(shown, "no placeholder flashed").toBe(false);
});
