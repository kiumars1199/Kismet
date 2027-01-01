// A member who opened Refunds, Contact or a legal page directly (from an email, a bookmark, a refresh) got the signed-out copy: "Log in ·
// Sign up" in the header and the sales bar at the bottom, until the browser learned who they were (independent read, Jan 1).
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed in, the legal pages and Contact arrive with the member's own header and tabs; signed out they are unchanged", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const email = `legal-shell-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("legal password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await page.waitForLoadState("load");

  for (const path of ["/refunds", "/contact", "/terms", "/privacy", "/disclaimer"]) {
    // as the server sends it, before any script has asked who this is
    const html = await (await page.request.get(path)).text();
    expect(html, `${path}: no sign-up button for a member`).not.toMatch(/>Sign up</);
    expect(html, path).toContain("My bets");
    expect(html, path).toContain("Market analytics, not financial advice. Based on past results. 18+.");
  }
  await page.goto("/refunds");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Refunds/);
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);

  // a tap from another page lands on it too, inside the same shell
  await page.goto("/account");
  await page.locator("footer").getByRole("link", { name: "Terms", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Terms of use" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();

  const out = await (await browser.newContext()).newPage();
  const res = await out.request.get("/refunds");
  const html = await res.text();
  expect(html).toMatch(/>Sign up</);
  expect(html).toContain("Refunds");
  expect((await out.request.get("/signed-in/refunds")).status(), "the twin is not a page of its own").toBe(404);
  await out.context().close();
});
