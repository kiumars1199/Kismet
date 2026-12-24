// Settings on a phone (Dec 24): straight to a section, and an iPhone, which has no browser pop-ups, is sent to Alerts instead of told "not supported".
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 440, height: 956 } });

test("the section buttons go to their section, clear of the header", async ({ page }) => {
  await page.goto("/settings");
  await page.getByTestId("settings-jump").getByRole("link", { name: "Notifications" }).click();
  const h = page.getByRole("heading", { name: "Notifications" });
  await expect(h).toBeInViewport();
  expect((await h.boundingBox())!.y).toBeGreaterThan(60);
});

test("without browser pop-ups: no dead switch, and the way to phone alerts", async ({ page }) => {
  await page.addInitScript(() => { delete (window as { Notification?: unknown }).Notification; });
  await page.goto("/settings");
  await expect(page.getByRole("switch", { name: "Pop-ups while Kismet is open" })).toHaveCount(0);
  await expect(page.getByText("doesn't support")).toHaveCount(0);
  await page.getByRole("link", { name: "Go to Alerts" }).click();
  await expect(page).toHaveURL(/\/alerts$/);
});
