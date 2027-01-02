// /about (signed out) is the plain "How it works" explainer, not a second front page (owner, Dec 7): no horizontal overflow at 390,
// no sign-in form here (Continue with Google, with its 18+ box, lives on /signup and /login: launch-wt1c-auth.spec.ts), one button to /signup,
// links to /pricing and /results, the risk note and the disclaimer footer.
import { expect, test } from "./fixtures";

test("how it works at 390: no horizontal scroll, one sign-up button, plans and results linked, risk note and disclaimer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How it works");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await expect(page.getByTestId("welcome-google")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
  await expect(page.getByTestId("bet-card")).toHaveCount(0);   // no sample bets: the front page has them
  await expect(page.getByRole("link", { name: "Start trial" })).toHaveCount(0);   // no plan cards: /pricing has them
  await expect(page.getByTestId("about-cta")).toHaveText("See today's bets, free");
  await expect(page.getByTestId("about-cta")).toHaveAttribute("href", "/signup");
  await expect(page.getByRole("main").getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/pricing");
  await expect(page.getByRole("main").getByRole("link", { name: "See how bets did live" })).toHaveAttribute("href", "/results");
  await expect(page.getByTestId("about-risk")).toContainText("Bet only what you can afford to lose.");
  await expect(page.getByRole("contentinfo")).toContainText("Market analytics, not financial advice. Based on past results. 18+.");
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(h, "a short page").toBeLessThan(2400);
});
