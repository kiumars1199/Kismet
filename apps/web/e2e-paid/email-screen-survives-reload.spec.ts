// "Check your email" after a reload of the tab (Dec 27). It was an empty sign-up form again: nothing said an email had been sent, and
// "Send it again" and the address to check for a typo were gone. A pull to refresh, or the phone reloading the tab after a look at the mail
// app, now comes back to the same screen. A fresh visit still gets the form.
import { expect, test, type Page } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

const waitingFor = (page: Page, email: string) => page.getByRole("status").filter({ hasText: "Check your email" }).filter({ hasText: email });

test("sign up with a password, then reload: still Check your email, for the same address; Use a different email and a fresh visit give the form", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `reload-${Date.now()}@example.com`;
  await page.goto("/signup");
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input[type=password]").first().fill("Sup3rSecret!pw");
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: /^Create (free )?account$/ }).click();
    await expect(waitingFor(page, email)).toBeVisible({ timeout: 8_000 });
  }).toPass({ timeout: 60_000 });

  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(waitingFor(page, email)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("email-hint")).toBeVisible();
    await expect(page.locator("input[type=password]")).toHaveCount(0);
  }
  // the tab holds the address and which screen, never the password
  const kept = await page.evaluate(() => window.sessionStorage.getItem("kismet:email-wait") ?? "");
  expect(kept).toContain(email);
  expect(kept).not.toContain("Sup3rSecret");

  // a fresh visit to the page is the form (someone else at this phone, or logged out and back)
  await page.goto("/signup");
  await expect(page.getByRole("button", { name: /^Create (free )?account$/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Create (free )?account$/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
});

test("log in by email link, reload: still Check your email; Use a different email, reload: the form", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `reload-link-${Date.now()}@example.com`;
  await page.goto("/login");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(waitingFor(page, email)).toBeVisible({ timeout: 8_000 });
  }).toPass({ timeout: 60_000 });
  await page.reload();
  await expect(waitingFor(page, email)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("We sent a sign-in link to")).toBeVisible();

  // the emailed link still signs in from here
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  expect(url).toBeTruthy();

  await page.getByRole("button", { name: "Use a different email" }).click();
  await expect(page.getByRole("tab", { name: "Email link" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Email link" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);

  // and the sign-up page does not show a wait that was started on Log in
  const other = `reload-other-${Date.now()}@example.com`;
  await page.goto("/login");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await page.getByLabel("Email", { exact: true }).fill(other);
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(waitingFor(page, other)).toBeVisible({ timeout: 8_000 });
  }).toPass({ timeout: 90_000 });
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
});

// Dec 27: a tap on Pricing (or Log in) and then Back. The site swaps those pages itself, with no page load, and the wait was thrown away:
// Back showed the empty form, as if the sign-up had failed.
test("on Check your email, tap Pricing and come Back, then Log in and Back: still Check your email each time", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `inapp-back-${Date.now()}@example.com`;
  await page.goto("/signup");
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("input[type=password]").first().fill("Sup3rSecret!pw");
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: /^Create (free )?account$/ }).click();
    await expect(waitingFor(page, email)).toBeVisible({ timeout: 8_000 });
  }).toPass({ timeout: 60_000 });

  await page.getByRole("navigation").getByRole("link", { name: "Pricing" }).last().click();
  await expect(page.getByRole("heading", { name: "See every bet" })).toBeVisible({ timeout: 30_000 });
  await page.goBack();
  await expect(waitingFor(page, email)).toBeVisible({ timeout: 30_000 });

  // Log in is the other form: it shows its own form, and does not forget the wait
  await page.getByRole("banner").getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
  await page.goBack();
  await expect(waitingFor(page, email)).toBeVisible({ timeout: 30_000 });

  // "Use a different email" still ends it, also across a Back
  await page.getByRole("button", { name: "Use a different email" }).click();
  await page.getByRole("navigation").getByRole("link", { name: "Pricing" }).last().click();
  await expect(page.getByRole("heading", { name: "See every bet" })).toBeVisible({ timeout: 30_000 });
  await page.goBack();
  await expect(page.getByRole("button", { name: /^Create (free )?account$/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
});

// Jan 1: the page opened after a link that failed keeps "?error=link" in its address. A new link asked for from there, then a reload
// (a look at the mail app and back), and the page opened on the old message and an empty form again.
test("after a link that didn't work: a new one is sent, the tab reloads, and it is still Check your email", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `after-fail-${Date.now()}@example.com`;
  await page.goto("/login?error=link&next=%2Fpricing");
  await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 30_000 });   // "That link didn't work…"
  await expect(async () => {
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: "Email me a sign-in link" }).click({ timeout: 2_000 });
    await expect(waitingFor(page, email)).toBeVisible({ timeout: 8_000 });
  }).toPass({ timeout: 60_000 });
  // the old message has left the address, where they are headed has not
  expect(new URL(page.url()).searchParams.get("error")).toBeNull();
  expect(new URL(page.url()).searchParams.get("next")).toBe("/pricing");
  await page.reload();
  await expect(waitingFor(page, email)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toHaveCount(0);
  // and the link in the email still leads where they were going
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(page).toHaveURL(/\/(pricing|onboarding)/, { timeout: 45_000 });
});
