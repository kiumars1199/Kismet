// Dec 26: every request asks the account service who is there. When it gave no answer, someone signed in was sent to Log in under "You were
// signed out", and their browser was marked as one whose session ended. The stand-in service fails every such check for "+goesdown" accounts.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("signed in, and the account service stops answering: 'not available right now', never 'You were signed out', and still signed in", async ({ page, context }) => {
  await page.setExtraHTTPHeaders({ "x-e2e-device": `blip-${Date.now()}` });
  const email = `blip-${Date.now()}+goesdown@example.com`;
  await page.goto("/signup?next=/account");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input[type=password]").fill("walk password 1");
  await page.getByRole("checkbox").check();
  await expect(async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click({ timeout: 3_000 });
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);   // signs in; from here on every "who is this?" fails

  // the private page they were heading to does not open, and nothing says they were signed out
  await expect(page).toHaveURL(/\/login\?next=.*error=unavailable/, { timeout: 30_000 });
  await expect(page.getByRole("alert").filter({ hasText: "Sign-in isn't available right now. Try again in a minute." })).toBeVisible();
  await expect(page.getByTestId("login-ended")).toHaveCount(0);
  await expect(page.getByText("You were signed out")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("next")).toMatch(/^\/(onboarding|account)/);

  // the browser is not marked as signed out, and keeps its session for when the service answers again
  const names = (await context.cookies()).map((c) => c.name);
  expect(names).not.toContain("me_ended");
  expect(names.some((n) => /^sb-.+-auth-token/.test(n))).toBe(true);

  // a private page asked for directly: the same, not "Create your free account"
  await page.goto("/bets");
  await expect(page).toHaveURL(/\/login\?next=%2Fbets&error=unavailable/);

  // a save behind the page: "try again", not "sign in"
  const save = await page.request.post("/api/data/watchlist", { data: {} });
  expect(save.status()).toBe(503);
  expect((await save.json()).error).toBe("Couldn't check your sign-in just now. Try again in a moment.");

  // the page's own "who am I?": not known yet, never "nobody"
  expect((await page.request.get("/api/me")).status()).toBe(503);

  // public pages still open
  await page.goto("/pricing");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
