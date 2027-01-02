// Jan 2, slow phone: "Continue with Google" tapped with the 18+ box unticked, before the page's code was running, sent the form: the page
// loaded again with "Tick the box…" and the email just typed was gone. With the code running the same tap sends nothing and keeps it.
import { expect, test } from "./fixtures";

for (const path of ["/signup", "/login"]) {
  test(`${path} without the code: Google tapped unticked sends nothing and the email stays`, async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 440, height: 956 } });
    const page = await ctx.newPage();
    await page.goto(path);
    const google = page.getByRole("button", { name: "Continue with Google" });
    test.skip(!(await google.count()), "Google sign-in is off in this build");
    await page.getByLabel("Email", { exact: true }).fill("kept@example.com");
    const posts: string[] = [];
    page.on("request", (r) => { if (r.method() === "POST") posts.push(new URL(r.url()).pathname); });
    let loads = 0;
    page.on("load", () => { loads++; });
    await google.click({ noWaitAfter: true });
    await page.waitForTimeout(1_000);
    expect(posts).toEqual([]);
    expect(loads).toBe(0);
    expect(new URL(page.url()).search).toBe("");
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue("kept@example.com");
    // ticked, it goes to Google as before
    await page.getByRole("checkbox").check();
    await Promise.all([page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/auth/google"), google.click({ noWaitAfter: true })]);
    await ctx.close();
  });
}

test("with the code: our own line asks for the tick, and Log in's box is not called required", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  const google = page.getByRole("button", { name: "Continue with Google" });
  test.skip(!(await google.count()), "Google sign-in is off in this build");
  await expect(page.getByRole("checkbox")).not.toHaveAttribute("required", "");
  await google.click();
  await expect(page.getByText("Tick this box to continue.")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
});
