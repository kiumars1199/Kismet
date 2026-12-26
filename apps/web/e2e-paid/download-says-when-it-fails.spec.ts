// Dec 26: Account → Download my data was a plain link. When the file could not be made, a phone saved the error as the "file", or the
// browser said only "Failed". The button now says so in words, and a file that can be made still saves under its dated name.
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "./fixtures";

async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/account");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: /Email me a sign-(in|up) link/ })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  for (const box of await page.getByRole("checkbox").all()) if (!(await box.isChecked())) await box.check();
  await page.getByRole("button", { name: /Email me a sign-(in|up) link/ }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

test("Download my data: a failure is said in words; a file that can be made is saved", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 440, height: 956 });
  const email = `download-${Date.now()}@example.com`;
  await signIn(page, email);
  await page.getByTestId("data-details").locator("summary").click();
  const button = page.getByRole("link", { name: "Download (JSON file)" });
  await expect(button).toBeVisible();

  // the file can't be made
  await page.route("**/api/account/export", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Couldn't prepare your export. Try again." }) }));
  let saved = 0;
  page.on("download", () => saved++);
  await expect(async () => {   // the first tap can land before the page's scripts are ready: then it is the plain link, as before
    await button.click();
    await expect(page.getByTestId("data-details").getByRole("alert")).toHaveText("Couldn't prepare your export. Try again.", { timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/account$/);
  await expect(button).toBeVisible();

  // it can
  await page.unroute("**/api/account/export");
  const before = saved;
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), button.click()]);
  expect(file.suggestedFilename()).toMatch(/^kismet-export-\d{4}-\d\d-\d\d\.json$/);
  const body = JSON.parse(await readFile((await file.path())!, "utf8"));
  expect(body.account.email).toBe(email);
  expect(body).toHaveProperty("journal");
  await expect(page.getByTestId("data-details").getByRole("alert")).toHaveCount(0);
  expect(saved).toBe(before + 1);
});
