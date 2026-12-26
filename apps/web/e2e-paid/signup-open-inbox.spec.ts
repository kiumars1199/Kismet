// "Check your email" (Dec 24): the step where a sign-up leaves Kismet. For the big web mail providers one button now opens the inbox,
// in a new tab, so the page and "Send it again" stay. A work address, whose inbox we can't know, gets no button.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

async function signUp(page: import("@playwright/test").Page, email: string) {
  await page.goto("/signup");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator("input").and(page.getByLabel("Password", { exact: true })).fill("a long password 1");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
}

test("a Gmail address gets Open Gmail: a new tab, nothing about the person in the link, and this page stays", async ({ page, context }) => {
  const email = `inbox-${Date.now()}@gmail.com`;
  await signUp(page, email);
  const open = page.getByTestId("open-inbox");
  await expect(open).toHaveText("Open Gmail");
  const href = (await open.getAttribute("href"))!;
  expect(href.startsWith("https://mail.google.com/mail/")).toBe(true);
  expect(href).not.toContain(email.split("@")[0]!);
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open).toHaveAttribute("rel", "noopener noreferrer");
  const box = (await open.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  // above the spam hint and the other actions: it is the next step
  expect(box.y).toBeLessThan((await page.getByTestId("email-hint").boundingBox())!.y);

  await context.route("https://mail.google.com/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>inbox</title>" }));
  const [tab] = await Promise.all([context.waitForEvent("page"), open.click()]);
  await tab.waitForLoadState();
  expect(await tab.evaluate(() => document.referrer)).toBe("");
  await tab.close();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByTestId("resend-email")).toBeVisible();
});

test("a work address gets no button; the sign-in link by email gets one too", async ({ page }) => {
  await signUp(page, `inbox-${Date.now()}@mycompany.example`);
  await expect(page.getByTestId("open-inbox")).toHaveCount(0);
  await expect(page.getByTestId("email-hint")).toBeVisible();

  await page.goto("/login");
  await page.getByRole("tab", { name: "Email link" }).click();
  await page.getByLabel("Email", { exact: true }).fill(`inbox-${Date.now()}@outlook.com`);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByTestId("open-inbox")).toHaveText("Open Outlook");
  await expect(page.getByTestId("open-inbox")).toHaveAttribute("href", "https://outlook.live.com/mail/");
});

test("Forgot password? with a Gmail address: Open Gmail sits under the note", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(`forgot-${Date.now()}@gmail.com`);
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByText("If that email has an account, we sent a reset link.", { exact: false })).toBeVisible();
  const open = page.getByTestId("open-inbox");
  await expect(open).toHaveText("Open Gmail");
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(open).toHaveAttribute("rel", "noopener noreferrer");
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // the form is still there to log in with
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeVisible();
});
