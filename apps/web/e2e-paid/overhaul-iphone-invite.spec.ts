// Inviting a friend, in WebKit at iPhone sizes (Dec 26; see overhaul-iphone-journey.spec.ts): the inviter's link, a friend who follows
// it and signs up, and the inviter's count going up. The file name puts it in the iphone-390 and iphone-430 projects.
import { expect, test, type Page } from "./fixtures";

const PASSWORD = "an iphone password 5";
/** No script error and never the error screens. WebKit logs every request that leaving a page cuts short, and Playwright reports those
 *  lines as page errors: a page being left, not a fault on it. */
function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => { const m = String(e).slice(0, 300); if (!/^(Error: )?Fetch API cannot load \S+ ?\S* due to access control checks/.test(m)) errors.push(m); });
  return async () => {
    expect(errors, "script errors on the way").toEqual([]);
    await expect(page.getByText("Something went wrong")).toHaveCount(0);
  };
}
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "nothing wider than the screen").toBeLessThanOrEqual(0);
/** A browser nobody has used: no cookies, and its own device for the mock. */
const anotherPhone = async (page: Page, name: string) => {
  await page.context().clearCookies();
  await page.context().setExtraHTTPHeaders({ "x-e2e-device": `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}` });
};
/** Fill the sign-up form already on screen, then open the link from the email: ends on setup. */
async function signUpHere(page: Page, email: string) {
  await expect(async () => {   // a tap before the scripts are ready does nothing, by design: fill and tap until it takes
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
    if (!(await page.getByRole("checkbox").isChecked())) await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).tap({ timeout: 2_000 });
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  const { url } = (await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string };
  await page.goto(url);
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
}

test("iPhone: an invite link brings a friend to sign-up, and the inviter's count goes up", async ({ page }) => {
  test.setTimeout(300_000);
  const clean = watch(page);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const inviter = `iphone-inviter-${stamp}@example.com`, friend = `iphone-friend-${stamp}@example.com`;

  const link = await test.step("the inviter signs up and finds their link", async () => {
    await anotherPhone(page, "iphone-inviter");
    await page.goto("/signup");
    await signUpHere(page, inviter);
    await page.goto("/invite");
    await expect(page.getByTestId("invite-counter")).toContainText("0 of 5", { timeout: 60_000 });
    await fits(page);
    const value = await page.getByRole("textbox", { name: "Your invite link" }).inputValue();
    expect(value).toMatch(/\/invite\/[a-z0-9]{8}$/);
    return new URL(value).pathname;   // the same path on this test server
  });

  await test.step("a friend on another phone follows it and signs up", async () => {
    await anotherPhone(page, "iphone-friend");
    await page.goto(link);
    await expect(page).toHaveURL(/\/signup/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Create your free account");
    await fits(page);
    await signUpHere(page, friend);
  });

  await test.step("the inviter logs in again and sees 1 of 5", async () => {
    await anotherPhone(page, "iphone-inviter-again");
    await page.goto("/login?next=%2Finvite");
    await expect(async () => {
      await page.getByLabel("Email", { exact: true }).fill(inviter);
      await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(PASSWORD);
      await page.getByRole("button", { name: "Log in", exact: true }).tap({ timeout: 2_000 });
      await expect(page).toHaveURL((u) => u.pathname !== "/login", { timeout: 8_000 });
    }).toPass({ timeout: 60_000 });
    await page.goto("/invite");
    await expect(page.getByTestId("invite-counter")).toContainText("1 of 5", { timeout: 60_000 });
    await fits(page);
  });
  await clean();
});
