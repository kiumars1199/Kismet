// Sign up and Log in on a phone (Dec 28, visual review): the Email box sat 6px lower on "Email link" than on "Password", so it jumped
// when the tab changed. The two forms space the label and the box the same now.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const path of ["/signup", "/login"]) {
  test(`${path}: the Email box stays where it is when the tab changes`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const email = page.getByLabel("Email", { exact: true });
    const before = (await email.boundingBox())!;
    await expect(async () => {
      await page.getByRole("tab", { name: "Email link" }).click();
      await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    const after = (await email.boundingBox())!;
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1);
    // the button keeps its distance from the box
    const btn = (await page.getByRole("button", { name: "Email me a sign-in link" }).boundingBox())!;
    expect(btn.y - (after.y + after.height)).toBeGreaterThanOrEqual(10);
  });
}
