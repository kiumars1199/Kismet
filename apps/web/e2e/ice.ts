// UI v2 (docs/design/ui-v2): the home rows hold the chance, price and payout; everything else about a bet (bet button, risk
// note, state note, "I placed this", Check, Why, how to place) lives in the bet detail. These helpers open it.
import { expect, type Locator, type Page } from "@playwright/test";

/** A home row: `venue` narrows to rows whose bet button exists ("us"/"intl") or not ("intl-only"). */
export const row = (page: Page, venue?: "us" | "intl" | "intl-only") =>
  page.locator(venue ? `article[data-testid=bet-card][data-venue=${venue}]` : "article[data-testid=bet-card]");

/** The open bet detail (the drawer; /m/[id] is the same body in the page). */
export const detail = (page: Page) => page.getByRole("dialog", { name: "Market details" });

/** Tap a row's title and wait for the detail to show its hero. */
export async function openRow(page: Page, r: Locator): Promise<Locator> {
  await r.locator("h3 a").click();
  const d = detail(page);
  await expect(d.getByTestId("ice-hero")).toBeVisible({ timeout: 30_000 });
  return d;
}

/** Open the first row on the page (of `venue`, if given). */
export async function openFirst(page: Page, venue?: "us" | "intl" | "intl-only"): Promise<Locator> {
  const r = row(page, venue).first();
  await expect(r).toBeVisible({ timeout: 30_000 });
  return openRow(page, r);
}

/** Close the detail with its close button (Escape also works). */
export async function closeDetail(page: Page) {
  await page.keyboard.press("Escape");
  await expect(detail(page)).toBeHidden();
}

/** Open "More numbers" in the detail (the pro sections: stake table, curve, headline return, details). */
export async function openMore(d: Locator): Promise<Locator> {
  const more = d.getByTestId("more-numbers");
  await more.locator(":scope > summary").click();
  return more;
}

/** /m/<id> (page mode): open "More numbers", where the full price chart, the venues block and the record sit. */
export async function openMoreOnPage(page: Page) {
  await page.getByTestId("more-numbers").locator(":scope > summary").click();
}
