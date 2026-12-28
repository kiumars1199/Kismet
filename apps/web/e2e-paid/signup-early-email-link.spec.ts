// Sign up before its scripts are here (Dec 28): "Email link", then the button. The address holds one mark, so the button's replaced the
// tab's, and when the scripts arrived the PASSWORD form was sent with no password: "Please fill out this field" on a box the person had
// chosen not to use. Now the button, after that tab, means both: it is named for the tab, and the email link is sent.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const path of ["/signup", "/login"]) {
  test(`${path}, scripts still loading: Email link, type, tap the button → the link is sent, once`, async ({ page }) => {
    test.setTimeout(120_000);
    const email = `early-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
    const posts: string[] = [];
    page.on("request", (r) => { if (r.method() === "POST" && /\/api\/auth\//.test(r.url())) posts.push(new URL(r.url()).pathname); });
    await page.route(/\.js(\?|$)/, async (route) => { await new Promise((r) => setTimeout(r, 6_000)); await route.continue().catch(() => {}); });
    await page.goto(path, { waitUntil: "domcontentloaded" });
    if (path === "/signup") await page.getByRole("checkbox").check();
    await page.getByTestId("early-tab").click();
    await expect(page).toHaveURL(/#email-link$/);
    // the button is the tab's own now: one button, named for what it will do
    const send = page.getByTestId("early-send-link");
    await expect(send).toBeVisible();
    await expect(send).toHaveText("Email me a sign-in link");
    await expect(page.getByTestId("early-send")).toBeHidden();
    expect((await send.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await send.click();
    await expect(page.getByTestId("early-send-wait")).toBeVisible();
    await expect(page.getByTestId("early-send")).toBeHidden();
    if (path === "/login") {
      // Log in's 18+ box belongs to the "Email link" tab, so it was not there to tick before the scripts: the tab opens, with the email
      // kept, and the form asks for the tick. Nothing was sent, least of all the password form.
      await expect(page.getByTestId("early-tab")).toHaveCount(0, { timeout: 60_000 });
      await expect(page.getByRole("tab", { name: "Email link" })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
      expect(posts).toEqual([]);
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    }
    // the scripts arrive: the email-link form is sent, with what was typed
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(email)).toBeVisible();
    expect(posts.filter((p) => /password/.test(p))).toEqual([]);   // the password form was never sent
    expect(posts.length).toBe(1);
    expect(new URL(page.url()).hash).toBe("");
  });
}

test("/signup, scripts still loading: Email link then the button with no email typed → the tab opens and nothing is sent", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/auth\//.test(r.url())) posts.push(r.url()); });
  await page.route(/\.js(\?|$)/, async (route) => { await new Promise((r) => setTimeout(r, 5_000)); await route.continue().catch(() => {}); });
  await page.goto("/signup", { waitUntil: "domcontentloaded" });
  await page.getByTestId("early-tab").click();
  await page.getByTestId("early-send-link").click();
  await expect(page.getByTestId("early-tab")).toHaveCount(0, { timeout: 60_000 });   // the scripts are here
  await expect(page.getByRole("tab", { name: "Email link" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  await page.waitForTimeout(500);
  expect(posts).toEqual([]);
  await expect(page.getByRole("heading", { name: "Check your email" })).toHaveCount(0);
});

test("/signup, scripts still loading, password tab: the button is still the password one", async ({ page }) => {
  await page.route(/\.js(\?|$)/, async (route) => { await new Promise((r) => setTimeout(r, 4_000)); await route.continue().catch(() => {}); });
  await page.goto("/signup", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("early-send")).toBeVisible();
  await expect(page.getByTestId("early-send")).toHaveText("Create account");
  await expect(page.getByTestId("early-send-link")).toBeHidden();
});
