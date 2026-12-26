// Dec 24: with two views of the same filters (what Duplicate makes), the menu always belonged to the first, so the copy could not be renamed or deleted.
import { expect, test, type Page } from "./fixtures";
import { expectPlanActive } from "./checkout";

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

async function signUpPro(page: Page, email: string) {
  await signUp(page, email);
  await page.getByTestId("checkout-pro").click();
  await expect(page).toHaveURL(/\/account\?checkout=success/, { timeout: 45_000 });
  await expectPlanActive(page);   // confirmed text, or the poll already reloaded /account
}

/** Changes to `path` wait for `go()`, then go through or fail. */
async function hold(page: Page, path: string, method: string, fail = false) {
  let go = () => {};
  const gate = new Promise<void>((r) => { go = r; });
  await page.route(path, async (r) => { if (r.request().method() !== method) return r.continue(); await gate; return fail ? r.abort() : r.continue(); });
  return go;
}


test("a view with the same filters as another has its own menu; default and delete react on the tap, and a failed delete comes back", async ({ page }) => {
  test.setTimeout(110_000);
  await page.setViewportSize({ width: 440, height: 956 });
  await signUpPro(page, `views-${Date.now()}@example.com`);
  await page.evaluate(async () => { for (const [i, n] of ["AAA", "BBB"].entries()) { const r = await fetch("/api/data/presets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: n, emoji: null, query: { v: 1 }, columns: null, sort: null, is_default: i === 0, position: i }) }); if (!r.ok) throw new Error(await r.text()); } });
  await page.goto("/markets"); await page.waitForLoadState("networkidle");
  await page.getByTestId("markets-tools").click();
  const bar = page.getByRole("toolbar", { name: "Saved views" });
  await bar.getByRole("button", { name: /^BBB/ }).click();
  const more = () => page.getByRole("button", { name: "More actions for BBB" }).click();
  let go = await hold(page, "**/api/data/presets/*", "PATCH");
  await more();
  await page.getByRole("menuitem", { name: "Open by default" }).click();
  await expect(page.getByRole("menu")).toBeHidden({ timeout: 1000 });
  await expect(bar.getByText("BBB")).toContainText("default", { timeout: 1000 });
  await expect(bar.getByText("AAA")).not.toContainText("default");
  go();
  await expect.poll(async () => ((await (await page.request.get("/api/data")).json()) as { presets: { name: string; is_default: boolean }[] }).presets.map((p) => `${p.name}:${p.is_default}`).sort().join()).toBe("AAA:false,BBB:true");
  go = await hold(page, "**/api/data/presets/*", "DELETE", true);
  await more();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("menuitem", { name: /again/ }).click();
  await expect(page.getByRole("menu")).toBeHidden({ timeout: 1000 });
  await expect(bar.getByText("BBB")).toBeHidden({ timeout: 1000 });
  go();
  await expect(page.getByTestId("save-failed")).toBeVisible();
  await expect(bar.getByText("BBB")).toBeVisible();
  await expect(page.getByText("Deleted “BBB”")).toHaveCount(0);
});
