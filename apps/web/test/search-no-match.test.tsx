// @vitest-environment jsdom
// iPhone walkthrough (Dec 12): a search with no suggestions was a silent list holding only "search for it". It now says
// nothing matched yet; with matches it says nothing extra.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }),
}));
vi.mock("@/lib/repo/hooks", () => ({ useCollection: () => [] }));
const suggest = vi.fn();
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), fetchSuggest: (q: string) => suggest(q) }));
const { SearchCombobox } = await import("@/components/search/SearchCombobox");

afterEach(() => { cleanup(); vi.useRealTimers(); suggest.mockReset(); });

async function typeIn(q: string) {
  vi.useFakeTimers();
  render(<SearchCombobox />);
  const box = screen.getByRole("combobox");
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: q } });
  await act(async () => { vi.advanceTimersByTime(100); await Promise.resolve(); });
}

describe("search suggestions", () => {
  it("say so when nothing matches", async () => {
    suggest.mockResolvedValue({ q: "zzqx", line: null, entities: [], topics: [], markets: [] });
    await typeIn("zzqx");
    expect(screen.getByTestId("search-no-match").textContent).toMatch(/No team, topic or bet matches/);
  });
  it("say nothing extra when something matches", async () => {
    suggest.mockResolvedValue({ q: "celtics", line: "Celtics", entities: [{ name: "Celtics", count: 1, best_roi: null }], topics: [], markets: [] });
    await typeIn("celtics");
    expect(screen.queryByTestId("search-no-match")).toBeNull();
  });
});
