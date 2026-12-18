// Simple bet card (owner, Dec 7): one card for every Kalshi bet. Face: plain title, "66% chance · pays 1.48x", "$10 → $14.80", the button,
// a small muted line with "Why this bet?", the risk note. The basis (fee, chance source, state) stays one tap away, collapsed.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ApiRow } from "@/lib/api";
import { kalshiChancePct, kalshiTitle } from "@/lib/kalshiHome";
import { readableText } from "@/lib/banned";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {}, prefetch() {} }), useSearchParams: () => new URLSearchParams() }));
const { KalshiRowView } = await import("@/components/screener/KalshiRow");

const row = (over: { question?: string; outcome?: string; ask?: number; fairProb?: number } = {}): ApiRow => {
  const side = { outcome: over.outcome ?? "Juventus", side_index: 0, ask: over.ask ?? 0.66, xvenue: { fee: 0.0157, at: 1 }, fair: over.fairProb ? { prob: over.fairProb, books: 5 } : undefined };
  return { market: { id: "kalshi:KXSERIEAGAME-X", question: over.question ?? "Juventus vs Udinese", url: "https://kalshi.com/markets/kxserieagame/x", closes_at: 2_000_000_000 }, side } as unknown as ApiRow;
};
const html = (r: ApiRow, more = 0) => renderToStaticMarkup(createElement(KalshiRowView, { r, more, sport: "Soccer", day: "Sat", old: null, href: "/m/x?side=0" }));

describe("simple bet card", () => {
  it("face: plain title, chance then payout, $10 line, button, risk note", () => {
    const h = html(row());
    const t = readableText(h);
    expect(t).toContain("Juventus to beat Udinese");
    expect(t).toContain("66% chance · pays 1.48x");
    expect(t).toContain("$10 → $14.80");
    expect(t).toContain("Bet on Kalshi");
    expect(t).toContain("Soccer · Sat");
    expect(h).toContain('data-testid="risk-note"');
    expect(t).toContain("Bet only what you can afford to lose.");
    expect(h).toContain("data-kalshi-credit");
  });
  it("Why this bet? is a collapsed details holding the basis and the state link", () => {
    const h = html(row({ fairProb: 0.7 }), 2);
    expect(h).toMatch(/<details data-testid="kalshi-basis"(?![^>]*\sopen(?:[=\s>]|$))/);
    const inside = h.slice(h.indexOf("</summary>"));
    expect(h).toContain("Why this bet?");
    expect(inside).toContain("kalshi-payout-basis");
    expect(inside).toContain("sharp sportsbooks");
    expect(inside).toContain("+2 more in this event");
    expect(inside).toContain("venue-availability");
    expect(h.slice(0, h.indexOf("<details"))).not.toContain("venue-availability");
  });
  it("the face never says price, edge, value or screener, and shows no cents", () => {
    const face = readableText(html(row()).split("<details")[0]!);
    expect(face).not.toMatch(/\b(price|edge|value|screener|best bet)\b|¢/i);
  });
  it("chance: the sportsbook chance when matched, else Kalshi's own price", () => {
    expect(kalshiChancePct({ ask: 0.84, fair: undefined })).toBe("84%");
    expect(kalshiChancePct({ ask: 0.84, fair: { prob: 0.644, books: 3 } as never })).toBe("64%");
    expect(kalshiChancePct({ ask: 0.525, fair: undefined })).toBe("52.5%");
  });
  it("title: 'to beat' when the side is one of the two names, else a plain sentence", () => {
    expect(kalshiTitle("Juventus vs Udinese", "Udinese")).toBe("Udinese to beat Juventus");
    expect(kalshiTitle("Colts at Texans", "Texans")).toBe("Texans to beat Colts");
    expect(kalshiTitle("Colts at Texans", "Houston")).toBe("Colts at Texans: Houston to win");   // Dec 8: a sentence, not "Q: side"
    expect(kalshiTitle("Den Haag vs Excelsior", "Tie")).toBe("Den Haag vs Excelsior: a draw");
    expect(kalshiTitle("76ers vs. Nets: O/U 220.5", "Over")).toBe("76ers vs. Nets: O/U 220.5: Over");
  });
});
