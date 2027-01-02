// Jan 2: a finger that went down on "Forgot password?" or "Email link" just before the page's code started, and came up just after, was no tap at
// all: what it had pressed was the stand-in link, and by then the real button was in its place. About one early tap in two hundred was lost that way.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const what of ["Forgot password?", "Email link", "Show"] as const) {
  test(`"${what}" pressed before the code starts and let go after it: still one tap`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.route("**/_next/static/chunks/**", async (route) => { await new Promise((ok) => setTimeout(ok, 2_500)); await route.continue().catch(() => {}); });
    await page.goto("/login", { waitUntil: "commit" });
    const stand = what === "Email link" ? page.getByTestId("early-tab") : what === "Show" ? page.getByRole("button", { name: "Show password" }) : page.getByTestId("early-forgot");
    const at = (await stand.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await expect(page.getByTestId("early-tab")).toHaveCount(0, { timeout: 60_000 });   // the real buttons are here
    await page.mouse.up();
    if (what === "Email link") await expect(page.getByRole("tab", { name: "Email link" })).toHaveAttribute("aria-selected", "true");
    else if (what === "Show") await expect(page.locator("input[autocomplete$='-password']")).toHaveAttribute("type", "text");
    else await expect(page.getByRole("status").filter({ hasText: "Enter your email above" })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });
}

test("let go somewhere else: no tap", async ({ page }) => {
  test.setTimeout(90_000);
  await page.route("**/_next/static/chunks/**", async (route) => { await new Promise((ok) => setTimeout(ok, 2_500)); await route.continue().catch(() => {}); });
  await page.goto("/login", { waitUntil: "commit" });
  const at = (await page.getByTestId("early-tab").boundingBox())!, forgot = (await page.getByTestId("early-forgot").boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await expect(page.getByTestId("early-tab")).toHaveCount(0, { timeout: 60_000 });
  await page.mouse.move(forgot.x + 20, forgot.y + 20);
  await page.mouse.up();
  await page.waitForTimeout(400);
  await expect(page.getByRole("tab", { name: "Email link" })).toHaveAttribute("aria-selected", "false");
  await expect(page.getByRole("status").filter({ hasText: "Enter your email above" })).toHaveCount(0);
});
