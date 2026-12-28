// Onboarding step 2 (Dec 28, interruption review): a payout or stake choice that could not be saved was shown, quietly undone, and setup
// went on as if it had been kept. And an amount of their own, once saved, stood in its field only as grey hint text after a reload.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a choice that can't be saved says so, and saving again clears it; a saved custom stake is in its field after a reload", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `onbsave-${Date.now()}@example.com`;
  await page.goto("/signup");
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
  await page.waitForURL(/\/onboarding/, { timeout: 60_000 });
  await expect(page.getByRole("button", { name: /^NFL/ })).toContainText("open", { timeout: 60_000 });
  await page.getByTestId("onboarding-bar").getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/#step-2$/);
  const said = page.getByRole("alert").filter({ hasText: "Couldn't save that. Check your connection, then tap it again." });

  // the connection drops for saves
  await page.route("**/api/data/profile", (r) => (r.request().method() === "GET" ? r.continue() : r.abort("internetdisconnected")));
  await page.getByRole("button", { name: "$50", exact: true }).click();
  await expect(said).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "$50", exact: true })).toHaveAttribute("aria-pressed", "false");   // not shown as chosen
  // back online: the same tap saves, and the message goes
  await page.unroute("**/api/data/profile");
  await page.getByRole("button", { name: "$50", exact: true }).click();
  await expect(page.getByRole("button", { name: "$50", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(said).toHaveCount(0);

  // an amount of their own
  const box = page.getByLabel("Other stake in dollars");
  const saved = page.waitForResponse((r) => r.url().includes("/api/data/profile") && r.request().method() !== "GET" && (r.request().postData() ?? "").includes("37") && r.ok());
  await box.fill("37");
  await saved;
  await page.reload();
  await expect(page.getByLabel("Other stake in dollars")).toHaveValue("37", { timeout: 30_000 });
  // a preset empties it again
  await page.getByRole("button", { name: "$25", exact: true }).click();
  await expect(page.getByLabel("Other stake in dollars")).toHaveValue("");
});
