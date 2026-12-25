// Chrome's "Translate this page" replaces each piece of text on the page with a <font> element of its own. React still holds the pieces
// it made, and the next time it took one out the browser threw: on a translated Pricing, choosing Monthly ended on "Something went wrong
// on our side"; on a translated Sign up, choosing "Email link" did (Dec 25). Here the page is rewritten the way the translator does it.
import { expect, test, type Page } from "./fixtures";

const translate = (page: Page) => page.evaluate(() => {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walk.nextNode()) { const n = walk.currentNode as Text; if (n.textContent?.trim() && !n.parentElement?.closest("script,style,noscript,font")) nodes.push(n); }
  for (const n of nodes) { const outer = document.createElement("font"), inner = document.createElement("font"); inner.textContent = n.textContent; outer.appendChild(inner); n.parentNode!.replaceChild(outer, n); }
  return nodes.length;
});
const noErrorPage = (page: Page) => expect(page.getByText("Something went wrong")).toHaveCount(0);

test("translated Pricing: Monthly shows the monthly prices, Yearly the yearly ones, no error page", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  const yearly = (await page.getByTestId("price-period-pro").innerText()).trim();
  expect(await translate(page)).toBeGreaterThan(20);
  await page.getByRole("radio", { name: /Monthly/ }).click();
  await noErrorPage(page);
  const monthly = (await page.getByTestId("price-period-pro").innerText()).trim();
  expect(monthly, "the price changed with the period").not.toBe(yearly);
  const main = page.getByRole("main");
  await expect(main).not.toContainText("billed yearly");   // the yearly line is gone, not left behind in translated form
  await expect(main).toContainText("a month");
  await translate(page);
  await page.getByRole("radio", { name: /Yearly/ }).click();
  await noErrorPage(page);
  await expect(page.getByTestId("price-period-pro")).toHaveText(yearly);
  await expect(main).toContainText("billed yearly");
});

test("translated Sign up and Log in: the Email link tab and back, then a sign-up", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  for (const path of ["/signup", "/login"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await translate(page);
    await page.getByRole("tab", { name: "Email link" }).click();
    await noErrorPage(page);
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("At least 8 characters");   // the password hint left with its form
    await translate(page);
    await page.getByRole("tab", { name: "Password" }).click();
    await noErrorPage(page);
    await expect(page.locator('input[type="password"]')).toBeVisible();
  }
  await page.goto("/signup");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await translate(page);
  await page.getByLabel("Email", { exact: true }).fill(`translated-${Date.now()}@example.com`);
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await noErrorPage(page);
});

test("translated onboarding: the step number moves on with the steps", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `translated-onb-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url);
  await expect(page).toHaveURL(/\/onboarding/);
  await expect(page.getByText("Step 1 of 3")).toBeVisible();
  for (const n of [2, 3]) {
    await translate(page);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText(`Step ${n} of 3`)).toBeVisible();
    await expect(page.getByText(`Step ${n - 1} of 3`)).toHaveCount(0);
    await noErrorPage(page);
  }
});
