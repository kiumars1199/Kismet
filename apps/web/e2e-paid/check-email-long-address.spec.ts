// Jan 2: a long email address ran out of the "Check your email" card and made the page wider than the screen.
import { expect, test } from "./fixtures";

for (const width of [320, 390]) {
  test(`Check your email at ${width}px: a long address stays inside the card`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.setExtraHTTPHeaders({ "x-e2e-device": `long-addr-${width}-${Date.now()}` });
    const email = `a.very.long.first.name.and.surname.${Date.now()}@a-long-company-name-example.com`;
    await page.goto("/signup");
    await page.waitForLoadState("networkidle");
    await page.getByRole("checkbox").check();
    await page.getByRole("tab", { name: "Email link" }).click();
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
    const shown = page.locator("[data-sent-to]");
    await expect(shown).toHaveText(email);
    const fit = await shown.evaluate((el) => {
      const card = el.closest('[role="status"]')!.getBoundingClientRect();
      return { inside: [...el.getClientRects()].every((r) => r.right <= card.right && r.left >= card.left), sideways: document.documentElement.scrollWidth > window.innerWidth };
    });
    expect(fit).toEqual({ inside: true, sideways: false });
  });
}
