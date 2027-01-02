// Jan 2: a visitor who had only asked for an email link (no account yet) was given the signed-in page shell on every page built per
// request, because the sign-in-in-progress cookie was taken for a session: member links in the footer, account calls that came back
// refused, a slower first paint.
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 440, height: 956 } });

test("a browser holding only the sign-in-in-progress cookie gets the signed-out shell", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "sb-e2e-auth-token-code-verifier", value: "abc", url: baseURL! }]);
  const refused: string[] = [];
  page.on("response", (r) => { if (r.status() === 401) refused.push(new URL(r.url()).pathname); });
  for (const path of ["/signup?next=%2Fbets", "/check", "/pricing"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    await expect(page.locator("body"), path).toHaveAttribute("data-session", "out");
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "My bets" }), path).toHaveCount(0);
  }
  expect(refused.filter((p) => p === "/api/data")).toEqual([]);
});
