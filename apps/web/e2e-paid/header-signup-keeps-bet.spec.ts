// The header's "Sign up" comes back to the bet it was tapped on (Jan 2). A visitor checked a bet, tapped Sign up, made an account and
// landed on Today: the bet had to be searched for again, while "Log in" beside it (and the limit card's own sign-up link) came back.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("sign up from a bet on Check a bet: after the email link and setup, back on the same bet and side", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setExtraHTTPHeaders({ "x-e2e-device": `hsu-${Date.now()}` });
  const email = `hsu-${Date.now()}@example.com`;
  await page.goto("/check?m=6417673&side=1");
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  const signup = page.getByTestId("header-signup");
  await expect(signup).toHaveAttribute("href", "/signup?next=%2Fcheck");
  await signup.click();
  await expect(page).toHaveURL(/\/signup\?next=%2Fcheck%3Fm%3D6417673%26side%3D1/, { timeout: 30_000 });   // the bet and side went along
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[type="password"]').fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/check\?m=6417673&side=1$/, { timeout: 10_000 });
  }).toPass({ timeout: 120_000 });
  await expect(page.getByTestId("chk-mult")).toBeVisible({ timeout: 30_000 });
  expect(((await (await page.request.get("/api/me")).json()) as { user?: { email?: string } }).user?.email).toBe(email);
});

test("from everywhere else Sign up is plain /signup: a new account starts on Today", async ({ page }) => {
  for (const from of ["/", "/pricing", "/about", "/results"]) {
    await page.goto(from);
    await expect(page.getByTestId("header-signup"), from).toHaveAttribute("href", "/signup");
  }
});
