// Jan 2, slow phone: "Create account" tapped before the page's code was running, with nothing typed. "One moment…" showed for about three
// seconds and then nothing did: no word on what was missing. Now the cursor is in the email box when the code arrives.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

for (const path of ["/signup", "/login"]) {
  test(`${path}: the button tapped early on an empty form ends with the cursor in the email box, and nothing sent`, async ({ page }) => {
    test.setTimeout(90_000);
    let release: () => void = () => {};
    const held = new Promise<void>((r) => { release = r; });
    await page.route("**/_next/static/chunks/**", async (route) => { await held; await route.continue(); });
    await page.goto(path, { waitUntil: "commit" });
    const posts: string[] = [];
    page.on("request", (r) => { if (r.method() === "POST") posts.push(new URL(r.url()).pathname); });
    await page.getByTestId("early-send").click();
    await expect(page.getByTestId("early-send-wait")).toBeVisible();
    release();
    await expect(page.getByRole("button", { name: path === "/signup" ? "Create account" : "Log in", exact: true })).toHaveAttribute("type", "submit", { timeout: 45_000 });
    await expect(page.getByLabel("Email", { exact: true })).toBeFocused();
    await expect(page).not.toHaveURL(/#/);
    expect(posts.filter((p) => p.startsWith("/api/auth/"))).toEqual([]);
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);      // pointed at, not told off (the framework's own empty announcer does not count)
  });
}

test("someone already typing their password when the code arrives is left where they are", async ({ page }) => {
  test.setTimeout(90_000);
  let release: () => void = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await page.route("**/_next/static/chunks/**", async (route) => { await held; await route.continue(); });
  await page.goto("/login", { waitUntil: "commit" });
  await page.getByTestId("early-send").click();
  const pw = page.locator("input").and(page.getByLabel("Password", { exact: true }));
  await pw.click();
  await pw.pressSequentially("half");
  release();
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toHaveAttribute("type", "submit", { timeout: 45_000 });
  await expect(pw).toBeFocused();
  await pw.pressSequentially(" done");
  await expect(pw).toHaveValue("half done");
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("");
});
