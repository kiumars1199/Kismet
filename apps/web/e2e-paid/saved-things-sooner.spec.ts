// Dec 31: a page asked who you are, waited for the answer, and only then asked for your saved things: My bets, My list and every star came a whole answer later.
import { expect, test, type Page } from "./fixtures";

async function signUp(page: Page, email: string) {
  await page.goto("/login?next=/pricing");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/pricing$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

test("signed in, the page asks for saved things without waiting to hear who it is", async ({ page }) => {
  test.setTimeout(120_000);
  await signUp(page, `sooner-${Date.now()}@example.com`);
  let release = () => {};
  const held = new Promise<void>((ok) => { release = ok; });
  await page.route(/\/api\/me$/, async (r) => { await held; await r.continue(); });
  let asked = 0;
  page.on("request", (r) => { if (new URL(r.url()).pathname === "/api/data" && r.method() === "GET") asked++; });
  await page.goto("/bets");
  await expect.poll(() => asked, { timeout: 5_000 }).toBe(1);   // "who is this" is still not answered; asked for once more only after about 8 s (lib/ask.ts)
  release();
  await expect(page.getByText("Loading your bets…")).toHaveCount(0);
  await expect(page.getByTestId("mybets-empty")).toBeVisible();
  expect(asked).toBe(1);
});

test("the page asks for the account itself, before any of its code is here, and the code does not ask again", async ({ page }) => {
  test.setTimeout(120_000);
  await signUp(page, `early-${Date.now()}@example.com`);
  let release = () => {};
  const held = new Promise<void>((ok) => { release = ok; });
  await page.route(/\/_next\/static\/.*\.js/, async (r) => { await held; await r.continue(); });
  const asked: string[] = [];
  page.on("request", (r) => { const p = new URL(r.url()).pathname; if (p === "/api/me" || (p === "/api/data" && r.method() === "GET")) asked.push(p); });
  const opened = page.goto("/bets");
  await expect.poll(() => [...asked].sort(), { timeout: 15_000 }).toEqual(["/api/data", "/api/me"]);
  release();
  await opened;
  await expect(page.getByTestId("mybets-empty")).toBeVisible();
  await page.waitForTimeout(1_000);
  expect([...asked].sort()).toEqual(["/api/data", "/api/me"]);
});
