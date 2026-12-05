// T-adm1: /admin/share and campaign links (/j/<slug>). Supabase: the in-app mock.
// The admin makes a link; a new phone opens a friend's invite link and then the campaign QR, signs up, skips
// onboarding and lands on today's bets. The scan and the sign-up show on /admin/share, and the friend's invite counter
// moves too (both cookies credited). A refresh of /j/<slug> isn't a second scan. Non-admins get 404 everywhere.
import { expect, test, type Page } from "./fixtures";

const ADMIN = "admin-e2e@example.com";   // playwright.paid.config.ts ADMIN_EMAILS

/** Magic-link sign-in through the mock inbox, from whatever sign-in page is open (/login or /signup). */
async function emailLink(page: Page, email: string) {
  await expect(async () => {   // retry until hydrated
    await page.getByRole("tab", { name: "Email link" }).click();
    await expect(page.getByRole("button", { name: /Email me a sign-(in|up) link/ })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await page.getByLabel("Email", { exact: true }).fill(email);
  for (const box of await page.getByRole("checkbox").all()) if (!(await box.isChecked())) await box.check();
  await page.getByRole("button", { name: /Email me a sign-(in|up) link/ }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 30_000 });
  const { url } = await (await page.request.get(`/e2e-mock/supabase/_inbox?email=${encodeURIComponent(email)}`)).json();
  await page.goto(url);
}

/** Signed in, past onboarding if it shows, on /account. */
async function signIn(page: Page, email: string) {
  await page.goto("/login?next=/account");
  await emailLink(page, email);
  await expect(async () => {
    if (new URL(page.url()).pathname === "/onboarding") await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/account$/, { timeout: 10_000 });
  }).toPass({ timeout: 90_000 });
}

test("campaign link: scan → sign up → onboarding → /, counted on /admin/share; invite still credited", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);

  // a friend (an ordinary user) whose invite link the new phone also opened
  const friendCtx = await browser.newContext();
  const friend = await friendCtx.newPage();
  await signIn(friend, `adm1-friend-${Date.now()}@example.com`);
  const invite = await (await friend.request.get("/api/invite")).json();
  expect(invite.url).toMatch(/\/invite\/[a-z0-9]{8}$/);

  // non-admins: 404 on the pages and on every API method (the friend is signed in, the guest isn't)
  const guest = await browser.newContext();
  for (const req of [friend.request, guest.request]) {
    for (const p of ["/admin/share", "/admin/share/qr", "/admin/share?link=x"]) expect((await req.get(p)).status(), p).toBe(404);
    expect((await req.get("/api/admin/campaigns")).status()).toBe(404);
    expect((await req.post("/api/admin/campaigns", { data: { action: "create", name: "x", slug: "xx" } })).status()).toBe(404);
    expect((await req.delete("/api/admin/campaigns")).status()).toBe(404);
  }

  // the admin makes a link
  const slug = `e2e-${Date.now().toString(36)}`;
  await page.goto("/admin/share");
  await expect(page.getByRole("heading", { name: "Admin · Share" })).toBeVisible({ timeout: 60_000 });
  const form = page.getByRole("form", { name: "New campaign link" });
  if (!(await form.isVisible())) await page.getByRole("button", { name: "New" }).click();
  await form.getByLabel("Name").fill(`E2E flyer ${slug}`);
  await form.getByLabel("Link").fill(slug);
  await form.getByRole("button", { name: "Create link" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/share\\?link=${slug}$`), { timeout: 30_000 });
  const sel = page.getByTestId("share-selected");
  await expect(sel).toHaveAttribute("data-slug", slug, { timeout: 30_000 });
  await expect(page.getByTestId("share-qr")).toBeVisible();
  await expect(page.getByTestId("share-url")).toHaveText(new RegExp(`/j/${slug}$`));
  await expect(page.getByTestId("scans-today")).toHaveText("0");
  await expect(page.getByTestId("signups-total")).toHaveText("0");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // Copy link (clipboard) and full screen
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByTestId("share-copy").click();
  await expect(sel.getByRole("status")).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/j/${slug}$`));
  await page.getByTestId("share-fullscreen").click();
  await expect(page.getByTestId("share-qr-full")).toHaveAttribute("data-slug", slug, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Scan to see today's best bets" })).toBeVisible();
  await page.getByRole("link", { name: "Close full screen" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/share\\?link=${slug}$`));

  // a new phone: the friend's invite link, then the campaign QR (and a refresh of it), then sign up
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const phone = await phoneCtx.newPage();
  expect((await phone.goto(invite.url))?.url()).toMatch(/\/signup/);
  const res = await phone.goto(`/j/${slug}`);
  expect(new URL(res!.url()).pathname).toBe("/about");   // Gate 2: the Welcome screen (Continue with Google or email)
  await phone.reload();   // within 5 minutes: not a second scan
  await phone.goto(`/j/${slug}`);
  const cookies = Object.fromEntries((await phoneCtx.cookies()).map((c) => [c.name, c]));
  expect(cookies.me_campaign?.value).toBe(slug);
  expect(cookies.me_campaign?.httpOnly).toBe(true);
  expect(cookies.me_invite?.value).toBe(invite.code);

  await phone.getByRole("link", { name: "Continue with email" }).click();   // from the Welcome screen to the sign-up form
  await expect(phone).toHaveURL(/\/signup/);
  await emailLink(phone, `adm1-new-${Date.now()}@example.com`);
  await expect(phone).toHaveURL(/\/onboarding/, { timeout: 60_000 });   // first sign-in: onboarding, then the bets
  await expect(async () => {
    if (new URL(phone.url()).pathname === "/onboarding") await phone.getByRole("button", { name: "Skip setup" }).click({ timeout: 10_000 });
    expect(["/", "/bets"]).toContain(new URL(phone.url()).pathname);
  }).toPass({ timeout: 90_000 });
  expect((await phoneCtx.cookies()).some((c) => c.name === "me_campaign")).toBe(false);   // read once, then cleared

  // counted on /admin/share: 1 scan, 1 sign-up today and all time
  await page.reload();
  await expect(page.getByTestId("scans-today")).toHaveText("1", { timeout: 30_000 });
  await expect(page.getByTestId("signups-today")).toHaveText("1");
  await expect(page.getByTestId("signups-total")).toHaveText("1");
  await expect(page.getByTestId("scans-total")).toHaveText("1 scan all time");
  await expect(page.getByTestId(`share-row-${slug}`)).toContainText("1");
  const api = await (await page.request.get("/api/admin/campaigns")).json();
  expect(api.links.find((l: { slug: string }) => l.slug === slug)).toMatchObject({ scans_total: 1, signups_total: 1 });

  // the invite still credited the friend
  await expect.poll(async () => (await (await friend.request.get("/api/invite")).json()).verified, { timeout: 30_000 }).toBe(invite.verified + 1);

  // unknown slugs go home without an error
  const unknown = await phone.goto("/j/no-such-link-here");
  expect(new URL(unknown!.url()).pathname).toBe("/");
  expect(unknown!.status()).toBeLessThan(400);

  // archive: the QR now opens the home page and stops counting; its sign-up stays
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Archive this link" }).click();
  await expect(page).toHaveURL(/\/admin\/share$/, { timeout: 30_000 });
  const after = await guest.newPage();
  expect(new URL((await after.goto(`/j/${slug}`))!.url()).pathname).toBe("/");
  const archived = (await (await page.request.get("/api/admin/campaigns")).json()).links.find((l: { slug: string }) => l.slug === slug);
  expect(archived).toMatchObject({ scans_total: 1, signups_total: 1 });
  expect(archived.archived_at).not.toBeNull();

  await Promise.all([friendCtx.close(), guest.close(), phoneCtx.close()]);
});
