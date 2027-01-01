// Contact on a phone with no mail app: "Email us" did nothing (independent read, Jan 1). "Copy address" puts it on the clipboard.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, permissions: ["clipboard-read", "clipboard-write"] });

test("Contact: Copy address copies the support address and says so, with nothing moving", async ({ page }) => {
  await page.goto("/contact");
  const copy = page.getByTestId("contact-copy");
  await expect(copy).toBeVisible();
  expect((await copy.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const quick = page.getByRole("heading", { name: "Quicker than an email" });
  const before = (await quick.boundingBox())!.y;
  const address = (await page.getByTestId("contact-email").getAttribute("href"))!.replace("mailto:", "");
  await expect(async () => { await copy.click(); await expect(page.getByTestId("contact-copied")).toHaveText("Copied. Paste it into your email app.", { timeout: 2_000 }); }).toPass({ timeout: 20_000 });
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
  expect((await quick.boundingBox())!.y, "the line has its room from the start").toBe(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);
});
