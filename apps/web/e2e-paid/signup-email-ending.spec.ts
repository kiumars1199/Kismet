// Sign up, an email typed without its ending (Dec 27). "sam@gmail" (easy on a phone) was sent as typed and the answer was "Enter a valid
// email and password.", which did not say which of the two to fix. A big provider is offered its .com; any other address without an
// ending is told so, in words about the email. Nothing is sent until it is fixed.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("sam@gmail is offered sam@gmail.com; another address without an ending is told what is missing; fixed, it signs up", async ({ page }) => {
  test.setTimeout(120_000);
  const sent: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/auth\/(password|magic-link)$/.test(new URL(r.url()).pathname)) sent.push(r.postData() ?? ""); });
  const name = `ending${Date.now()}`;
  await page.goto("/signup");
  const email = page.getByLabel("Email", { exact: true });
  const create = page.getByRole("button", { name: "Create account", exact: true });
  await expect(create).toBeVisible({ timeout: 60_000 });
  await page.locator("input[type=password]").first().fill("Sup3rSecret!pw");
  await page.getByRole("checkbox").first().check();

  await email.fill(`${name}@gmail`);
  await create.click();
  await expect(page.getByTestId("email-typo-fix")).toHaveText(`${name}@gmail.com`);
  expect(sent).toEqual([]);

  await email.fill(`${name}@mycompany`);
  await create.click();
  await expect(page.getByRole("alert").filter({ hasText: "That email address is missing its ending, like .com. Check it and try again." })).toBeVisible();
  await expect(page.getByText("Enter a valid email and password")).toHaveCount(0);
  expect(sent).toEqual([]);

  await email.fill(`${name}@example.com`);
  await create.click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  expect(sent).toHaveLength(1);
});

test("log in by email link with an address that has no ending: the same words, nothing sent", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/auth/magic-link") sent.push(r.postData() ?? ""); });
  await page.goto("/login");
  await expect(async () => {
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill("sam@mycompany");
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "That email address is missing its ending, like .com." })).toBeVisible();
  expect(sent).toEqual([]);
});
