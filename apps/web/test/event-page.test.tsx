// @vitest-environment jsdom
// Dec 24: an event whose games were over said "Closed" and, right below, "10 open bets"; and every card repeated the game the heading names.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import raw from "./fixtures/markets.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, prefetch() {} }), usePathname: () => "/event/x", useSearchParams: () => new URLSearchParams() }));
import { EventView } from "@/components/screener/EventView";

window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;   // a phone

type Row = { id: string; question: string; event: string; event_id: string; closes_at: number };
const all = (raw as unknown as { markets: Row[] }).markets;
const id = all.find((m) => m.question.startsWith("Devin Booker"))!.event_id;
const page = (closes: number) => {
  const markets = all.filter((m) => m.event_id === id).map((m) => ({ ...m, closes_at: closes }));
  const { container } = render(<EventView ev={{ event_id: id, event: markets[0]!.event, markets, flags: [] } as never} />);
  return { text: container.textContent!, n: markets.length };
};
afterEach(cleanup);

describe("the event page", () => {
  const now = Math.floor(Date.now() / 1000);
  it("closed: says so, and calls no bet open", () => {
    const { text, n } = page(now - 3600);
    expect(text).toContain(`Betting has closed. The ${n} bets below show the last price we saw.`);
    expect(text).not.toContain("open bets");
    expect(text).toContain("Jalen Green: 2 or more assists");
    expect(text).not.toContain("(Suns vs Nuggets)");
  });
  it("open: counts the open bets", () => {
    const { text, n } = page(now + 3600);
    expect(text).toContain(`${n} open bets`);
    expect(text).not.toContain("Betting has closed");
  });
});
