// Sign-up (Dec 24): an email that already has an account gets the same "Check your email". No email was sent to it, and the screen said so
// and offered the way in. Dec 27: that account is sent a sign-in link, so the email does come and opening it signs them in.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 }, hasTouch: true });

test("signing up again with an address that has an account: the screen offers the password way in, and it gets them in", async ({ page }) => {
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
  await expect(line).toContainText("Already have an account with this email? The link we sent signs you in. Or log in with your password");
  const link = line.getByRole("link", { name: "log in with your password" });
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

// Dec 27: the screen says "open the link we sent", and for an address that already had an account nothing was sent. Someone who forgot
// they had an account waited for nothing. That account now gets a sign-in link: the email comes, and opening it signs them in.
test("signing up again with an address that has an account: an email does come, and its link signs them in to their old account", async ({ page }) => {
  const email = `again-link-${Date.now()}@example.com`, password = "a long password 1";
  const inbox = async () => ((await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json()) as { url: string | null }).url;
  const create = async (pw: string) => {
    await page.goto("/signup");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(pw);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).tap();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  };
  await create(password);
  const first = (await inbox())!;
  await page.goto(first);
  await expect(page).toHaveURL(/\/onboarding/);
  const me = (await (await page.request.get("/api/me")).json()) as { user: { id: string } };
  await page.context().clearCookies();   // months later, signed out, they forget and sign up again, with another password

  await create("some other password 2");
  const second = (await inbox())!;
  expect(second).not.toBe(first);   // a new email came
  await page.goto(second);
  await expect(page).not.toHaveURL(/\/login|\/auth\/callback/, { timeout: 20_000 });
  const again = (await (await page.request.get("/api/me")).json()) as { user: { id: string; email: string } };
  expect(again.user.id).toBe(me.user.id);   // their old account, not a second one
  expect(again.user.email).toBe(email);

  // the password typed the second time was not put on the account: the old one still opens it, the new one does not
  await page.context().clearCookies();
  const login = async (pw: string) => {
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill(pw);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Log in", exact: true }).tap();
  };
  await login("some other password 2");
  await expect(page.getByRole("alert").filter({ hasText: /Wrong email or password/ })).toBeVisible();
  await login(password);
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
});
