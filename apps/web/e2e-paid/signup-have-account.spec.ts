// Sign-up (Dec 24): an email that already has an account gets the same "Check your email" and no new email. The screen now says so and
// offers the way in.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true });

test("signing up again with an address that has an account: the screen says no email is coming, and Log in instead gets them in", async ({ page }) => {
  const email = `again-${Date.now()}@example.com`, password = "a long password 1";
  const create = async () => {
    await page.goto("/signup");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(password);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).tap();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  };
  // the first time: a real new account, confirmed from the email
  await create();
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(page).not.toHaveURL(/\/auth\/callback/);
  await page.context().clearCookies();   // months later, signed out, they forget and sign up again

  await create();
  const line = page.getByTestId("have-account");
  await expect(line).toContainText("Already have an account with this email? Then no new email is coming.");
  const link = line.getByRole("link", { name: "Log in instead" });
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // Dec 26: that 44px was a box in the sentence, which pushed the paragraph's second line down, away from its first. The lines are evenly
  // spaced now: the paragraph is exactly as tall as its lines of text.
  const { height, lineHeight, lines } = await line.evaluate((p) => {
    const lh = parseFloat(getComputedStyle(p).lineHeight);
    const range = document.createRange(); range.selectNodeContents(p);
    const tops = new Set([...range.getClientRects()].filter((r) => r.width > 1 && r.height < lh * 1.5).map((r) => Math.round(r.bottom)));
    return { height: p.getBoundingClientRect().height, lineHeight: lh, lines: tops.size };
  });
  expect(lines).toBeGreaterThanOrEqual(2);
  expect(Math.abs(height - lines * lineHeight)).toBeLessThanOrEqual(1);
  await expect(page.getByTestId("resend-email")).toBeInViewport();   // the card still fits above the bottom bar
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(440);

  await link.tap();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Log in", exact: true }).tap();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
});
