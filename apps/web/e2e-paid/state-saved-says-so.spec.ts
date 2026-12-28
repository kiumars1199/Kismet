// The state picker on its own page (Dec 28). A pick snapped back to the old value until the server answered, and a save that worked
// said nothing. Now the box keeps the pick and the line beside "State" says Saving…, then Saved.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("slow save: the box keeps the pick, says Saving… then Saved, and the pick is there after a refresh", async ({ page }) => {
  await page.goto("/state");
  const box = page.getByTestId("state-select");
  const said = page.getByTestId("state-saved");
  await expect(box).toHaveValue("");
  await expect(said).toHaveText("");
  const top = async () => (await box.boundingBox())!.y;
  const before = await top();
  await page.route("**/api/state", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await new Promise((r) => setTimeout(r, 1_500));
    await route.continue();
  });
  await box.selectOption("NV");
  await expect(said).toHaveText("Saving…");
  await expect(box).toHaveValue("NV");   // not back to "Not set" while it saves
  await expect(said).toHaveText("Saved", { timeout: 15_000 });
  await expect(box).toHaveValue("NV");
  expect(await top(), "nothing moved").toBe(before);
  await page.unroute("**/api/state");
  await page.reload();
  await expect(page.getByTestId("state-select")).toHaveValue("NV");
  await expect(page.getByTestId("state-saved")).toHaveText("");
});

test("a save that fails: the old value is back, with the message, and no Saved", async ({ page }) => {
  await page.goto("/state");
  const box = page.getByTestId("state-select");
  await box.selectOption("TX");
  await expect(page.getByTestId("state-saved")).toHaveText("Saved", { timeout: 15_000 });
  await page.route("**/api/state", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await box.selectOption("NV");
  await expect(page.getByRole("alert").filter({ hasText: "Couldn't save your state. Try again." })).toBeVisible({ timeout: 15_000 });
  await expect(box).toHaveValue("TX");
  await expect(page.getByTestId("state-saved")).toHaveText("");
});

test("from a page (?next=): Saving… shows until that page is back", async ({ page }) => {
  await page.goto("/state?next=%2Fpricing");
  await page.route("**/api/state", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await new Promise((r) => setTimeout(r, 1_000));
    await route.continue();
  });
  await page.getByTestId("state-select").selectOption("NY");
  await expect(page.getByTestId("state-saved")).toHaveText("Saving…");
  await expect(page).toHaveURL(/\/pricing$/, { timeout: 15_000 });
});
