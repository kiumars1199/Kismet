// The plain /signup and /login are ready-made pages (lib/static-routes.ts SIGNED_OUT_TWINS). While they were made, the header read the
// internal path ("/signed-out/signup") and drew both "Log in" and "Sign up"; the browser, on /signup, drew one. React then threw the
// server's page away and drew it again on every load (error #418, Dec 23). The first HTML must already be the page the browser draws.
import { expect, test } from "./fixtures";

for (const [path, shown, hidden] of [["/signup", "Log in", "Sign up"], ["/login", "Sign up", "Log in"]] as const) {
  test(`${path}: the ready-made page is the one the browser draws (no React error, no second draw)`, async ({ page, request }) => {
    const html = await (await request.get(path)).text();
    const header = /<header[\s\S]*?<\/header>/.exec(html)?.[0] ?? "";
    expect(header).toContain(`>${shown}</a>`);
    expect(header).not.toContain(`>${hidden}</a>`);

    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.setViewportSize({ width: 440, height: 956 });
    await page.goto(path);
    await expect(page.getByRole("button", { name: path === "/signup" ? "Create account" : "Log in", exact: true })).toBeEnabled();
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });
}
