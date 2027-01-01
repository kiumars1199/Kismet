// @vitest-environment jsdom
// Jan 1: in the search at the top, every letter took the whole list of suggestions away until the next answer came, so on a phone it blinked
// with each letter. The last answer stays until the next one is here.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }),
}));
vi.mock("@/lib/repo/hooks", () => ({ useCollection: () => [] }));
const suggest = vi.fn();
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), fetchSuggest: (q: string, _v: unknown, o: unknown) => suggest(q, o) }));
const { SearchCombobox } = await import("@/components/search/SearchCombobox");

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); suggest.mockReset(); });

const answer = (q: string, ...names: string[]) => ({ q, line: "", entities: names.map((name) => ({ name, count: 1, best_roi: null })), topics: [], markets: [] });
const type = async (q: string) => {
  fireEvent.change(screen.getByRole("combobox"), { target: { value: q } });
  await act(async () => { vi.advanceTimersByTime(100); await Promise.resolve(); });
};
const rows = () => screen.queryAllByRole("option").map((x) => x.textContent!.replace(/1 open|Enter$/g, "").trim());
const start = () => { render(<SearchCombobox />); fireEvent.focus(screen.getByRole("combobox")); };

it("keeps the suggestions while the next letter's are on their way, then shows the new ones", async () => {
  start();
  suggest.mockResolvedValueOnce(answer("lak", "Lakers", "Lakeland"));
  await type("lak");
  expect(rows()).toEqual(["Lakers", "Lakeland", expect.stringContaining("lak")]);
  let arrive!: (v: unknown) => void;
  suggest.mockReturnValueOnce(new Promise((r) => { arrive = r; }));
  await type("laker");
  expect(rows()).toEqual(["Lakers", "Lakeland", expect.stringContaining("“laker”")]);   // "search for" says what is typed now
  await act(async () => { arrive(answer("laker", "Lakers")); await Promise.resolve(); });
  expect(rows()).toEqual(["Lakers", expect.stringContaining("“laker”")]);
});

it("doesn't keep them for other words, nor when the answer fails", async () => {
  start();
  suggest.mockResolvedValueOnce(answer("lak", "Lakers"));
  await type("lak");
  suggest.mockReturnValueOnce(new Promise(() => {}));
  await type("bos");
  expect(rows()).toEqual([expect.stringContaining("“bos”")]);
  suggest.mockResolvedValueOnce(answer("bost", "Boston"));
  await type("bost");
  suggest.mockRejectedValueOnce(new Error("offline"));
  await type("bosto");
  expect(rows()).toEqual([expect.stringContaining("“bosto”")]);
});

it("a row picked with the arrow keys is let go when new rows arrive", async () => {
  start();
  suggest.mockResolvedValueOnce(answer("lak", "Lakers", "Lakeland"));
  await type("lak");
  let arrive!: (v: unknown) => void;
  suggest.mockReturnValueOnce(new Promise((r) => { arrive = r; }));
  await type("lake");
  const picked = () => screen.getAllByRole("option").filter((x) => x.getAttribute("aria-selected") === "true").length;
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
  expect(picked()).toBe(1);
  await act(async () => { arrive(answer("lake", "Lakeland")); await Promise.resolve(); });
  expect(picked()).toBe(0);
});
