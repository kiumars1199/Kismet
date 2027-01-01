// The site-wide helpers (bet window, shortcuts, account boot…) load after the page, each in its own file. They sit outside every page's
// own error screen, so one dropped request replaced the whole page, a half-filled sign-up form included, with "This page didn't finish
// loading" (independent read, Jan 1). Each is asked for again before that can happen.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("sign-up: every late file's first request is dropped, and the page and what was typed stay", async ({ page }) => {
  test.setTimeout(120_000);
  // the files the page itself names are let through; any other script is one fetched later (the helpers): its first request fails
  const html = await (await page.request.get("/signup")).text();
  const named = new Set([...html.matchAll(/\/_next\/static\/chunks\/[^"'\\ ]+\.js/g)].map((m) => m[0]));
  const dropped = new Set<string>();
  await page.route("**/_next/static/chunks/**/*.js", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (named.has(path) || dropped.has(path)) return route.continue();
    dropped.add(path);
    return route.abort("connectionreset");
  });
  await page.goto("/signup");
  await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled({ timeout: 30_000 });
  await page.getByLabel("Email", { exact: true }).fill("kept@example.com");
  await page.waitForTimeout(7_000);   // both tries again (1 s, then 3 s) have had their turn
  expect(dropped.size, "some late files were dropped").toBeGreaterThan(0);
  await expect(page.getByRole("heading", { name: /didn't finish loading|Something went wrong|just updated/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Create your free account" })).toBeVisible();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("kept@example.com");
  await expect(page.locator("header").first()).toBeVisible();
});
