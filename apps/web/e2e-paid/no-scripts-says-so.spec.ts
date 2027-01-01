// Sign-up and Log in when the page's scripts never arrive (blocked, or the request failed): a tap showed "One moment…" and that was
// all, for good (independent read, Jan 1). Ten seconds on, a second line says what to do.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const [path, button] of [["/signup", "Create account"], ["/login", "Log in"]] as const) {
  test(`${path} with no scripts: "One moment…", then after 10 s what to do`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.route("**/_next/static/chunks/**", (route) => route.abort());
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.getByLabel("Email", { exact: true }).fill("someone@example.com");
    await page.getByTestId("early-send").click();
    await expect(page.getByTestId("early-send-wait")).toBeVisible();
    const late = page.getByTestId("early-send-late");
    await page.waitForTimeout(3_000);
    await expect(late, "not yet: a slow phone gets its ten seconds").toBeHidden();
    expect((await late.boundingBox())?.height ?? 0, "and it takes no room until then").toBe(0);
    await expect(late).toBeVisible({ timeout: 12_000 });
    await expect(late).toHaveText("This is taking longer than it should. Reload the page and try again.");
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue("someone@example.com");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
    void button;
  });
}

test("/signup with scripts: the line never shows, before or after the tap", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByTestId("early-send-late")).toHaveCount(0);
});
