// Dec 25: every signed-in page asked for Today twice (the logo's light copy, then the tab's whole page), and a page short enough to show its
// footer loaded the legal pages ahead too. Each one is a server call the visitor pays for in the seconds they are most likely to tap.
import { expect, test } from "@playwright/test";

test("a page loads Today ahead once, never the legal pages, and the logo still opens Today at once", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (u.searchParams.has("_rsc")) asked.push(u.pathname); });
  await page.goto("/check");
  await page.waitForLoadState("networkidle");
  expect(asked.filter((p) => p === "/")).toHaveLength(1);
  expect(asked.filter((p) => ["/terms", "/privacy", "/refunds", "/disclaimer"].includes(p))).toEqual([]);

  asked.length = 0;
  await page.getByRole("link", { name: "Kismet", exact: true }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(asked.filter((p) => p === "/")).toEqual([]);   // the tab's copy was used

  await page.getByRole("contentinfo").getByRole("link", { name: /Privacy/ }).click();
  await expect(page).toHaveURL(/\/privacy$/);
});
