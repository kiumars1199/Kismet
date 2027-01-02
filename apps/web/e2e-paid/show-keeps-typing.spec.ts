// Jan 2: tapping "Show" moved the focus out of the password box, so the next letter typed went nowhere (and a phone's keyboard closed).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const path of ["/signup", "/login"]) {
  test(`${path}: typing goes on after Show and after Hide`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const box = page.locator("input").and(page.getByLabel("Password", { exact: true }));
    await box.click();
    await page.keyboard.type("abcd");
    const show = page.getByRole("button", { name: "Show password" });
    await show.click();
    await expect(box).toHaveAttribute("type", "text");
    await expect(box).toBeFocused();
    await page.keyboard.type("efgh");
    await show.click();
    await expect(box).toHaveAttribute("type", "password");
    await page.keyboard.type("ij");
    await expect(box).toHaveValue("abcdefghij");
    // the keyboard still reaches the control, and Space works it
    await show.focus();
    await page.keyboard.press("Space");
    await expect(box).toHaveAttribute("type", "text");
  });
}
