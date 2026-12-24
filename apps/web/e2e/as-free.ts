import type { Page } from "@playwright/test";

/** The demo has every plan's features, so the Parlay checker answers by itself there, as on Pro and Premium (Dec 24). This page is on Free, as far
 *  as the browser knows: "Check this parlay" is a tap. Call before the first goto. */
export async function asFree(page: Page) {
  await page.route("**/api/me", async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, json: { ...(await res.json()), tier: "free" } }); });
  await page.addInitScript(() => {
    const set = () => { if (!document.body) return false; document.body.dataset.tier = "free"; return true; };
    if (!set()) { const o = new MutationObserver(() => { if (set()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); }
  });
}
