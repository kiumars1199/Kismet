// On a page the browser translated, a bet's page switched to its other side went on naming the first side and its payout (Dec 25).
import { expect, test, type Page } from "./fixtures";

const translate = (page: Page) => page.evaluate(() => {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), nodes: Text[] = [];
  while (walk.nextNode()) { const n = walk.currentNode as Text; if (n.textContent?.trim() && !n.parentElement?.closest("script,style,noscript,font")) nodes.push(n); }
  for (const n of nodes) { const outer = document.createElement("font"), inner = document.createElement("font"); inner.textContent = n.textContent; outer.appendChild(inner); n.parentNode!.replaceChild(outer, n); }
});

test("translated Kalshi bet: the other side shows its own name, price and payout, and back", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/signup");
  const email = `translated-side-${Date.now()}@example.com`;
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url);
  await expect(page).toHaveURL(/\/onboarding/);
  await page.goto("/m/kalshi%3AKXNFLGAME-26DEC00-X?side=0");
  const d = page.getByTestId("kalshi-detail");
  await expect(d).toContainText("$10 → $12.04");
  await page.waitForLoadState("networkidle");
  await translate(page);
  await d.locator('a[href*="side=1"]').first().click();
  await expect(d.locator('[data-slot="price"]')).toHaveText("19%");
  await expect(d).toContainText("$10 → $49.81");
  await expect(d).toContainText("Bet Not Houston");
  await expect(d).not.toContainText("$12.04");
  await translate(page);
  await d.locator('a[href*="side=0"]').first().click();
  await expect(d.locator('[data-slot="price"]')).toHaveText("82%");
  await expect(d).toContainText("$10 → $12.04");
  await expect(d).not.toContainText("$49.81");
});
