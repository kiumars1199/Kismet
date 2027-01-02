// T-wt2d: the signed-out /m/<id> teaser offers "Check this bet" beside "Add to combo checker", in the same row, so the first view doesn't move.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TeaserView } from "./Teaser";

const t = { kind: "market" as const, id: "6674492", title: "Denmark vs. Norway: O/U 2.5", category: "Sports", closes_at: 1795372009, price: 0.5, price_outcome: "Over" };

describe("TeaserView", () => {
  const html = renderToStaticMarkup(<TeaserView t={t} path="/m/6674492" />);
  it("links Check this bet to /check?m=<id>&side=0 and keeps Add to parlay checker", () => {
    expect(html).toMatch(/<a[^>]*href="\/check\?m=6674492&amp;side=0"[^>]*>Check this bet<\/a>/);
    expect(html).toMatch(/<a[^>]*href="\/check\/combo\?m=6674492"[^>]*>Add to parlay checker<\/a>/);
  });
  it("a link that names the other side checks that side (Jan 1: it always checked the first)", () => {
    for (const [path, side] of [["/m/6674492?side=1", 1], ["/m/6674492?ref=a&side=1", 1], ["/m/6674492?side=0", 0], ["/m/6674492?side=12", 0], ["/m/6674492?aside=1", 0]] as const)
      expect(renderToStaticMarkup(<TeaserView t={{ ...t, on_side: side }} path={path} />), path).toContain(`href="/check?m=6674492&amp;side=${side}"`);
    // a bet whose other side could not be named stays the first side's page whatever the link says: so does its check
    expect(renderToStaticMarkup(<TeaserView t={t} path="/m/6674492?side=1" />)).toContain('href="/check?m=6674492&amp;side=0"');
  });
  it("onSide says which side it named", async () => {
    const { onSide } = await import("@/lib/teaser");
    expect(onSide(t, 1).on_side).toBe(1);
    expect(onSide(t, 1).price_outcome).toBe("Under");
    expect(onSide({ ...t, price_outcome: undefined }, 1).on_side).toBeUndefined();
    expect(onSide(t, null).on_side).toBeUndefined();
  });
  it("puts both in one row (one wrapper), so no extra line is added to the card", () => {
    const row = html.match(/<div[^>]*data-testid="teaser-checks"[^>]*>(.*?)<\/div>/s)![1]!;
    expect(row).toContain("Check this bet");
    expect(row).toContain("Add to parlay checker");
  });
  it("an event teaser has neither", () => {
    const e = renderToStaticMarkup(<TeaserView t={{ ...t, kind: "event" }} path="/event/1" />);
    expect(e).not.toContain("Check this bet");
  });
});
