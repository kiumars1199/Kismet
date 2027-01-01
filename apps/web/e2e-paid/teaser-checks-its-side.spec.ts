// A signed-out bet page opened from a link that names a side ("…?side=1") is titled and priced for that side, but "Check this bet"
// always checked the first one: the other team's check, on the day's one free check (independent read, Jan 1).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed-out bet page: Check this bet checks the side the page names", async ({ page }) => {
  const id = ((await (await page.request.get("/api/markets?limit=3")).json()) as { rows?: { market: { id: string } }[] }).rows?.[0]?.market.id ?? "6674492";   // as launch-wt2d does
  for (const side of [1, 0] as const) {
    await page.goto(`/m/${encodeURIComponent(id)}?side=${side}`);
    const check = page.getByTestId("teaser-checks").getByRole("link", { name: "Check this bet" });
    await expect(check).toBeVisible({ timeout: 30_000 });
    await expect(check).toHaveAttribute("href", `/check?m=${encodeURIComponent(id)}&side=${side}`);
  }
  await page.goto(`/m/${encodeURIComponent(id)}`);
  await expect(page.getByTestId("teaser-checks").getByRole("link", { name: "Check this bet" })).toHaveAttribute("href", `/check?m=${encodeURIComponent(id)}&side=0`);
});
