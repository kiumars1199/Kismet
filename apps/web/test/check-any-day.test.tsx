// @vitest-environment jsdom
// Jan 1: "nfl tonight" with no game tonight said "Try a team or a topic". It says no bet is open for that day, and the sport is one tap away.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/check" }));
import { CheckClient, NO_DAY_TEXT, anyDayLabel } from "@/components/check/CheckClient";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("one tap searches the sport without the day", async () => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(String(u), "https://x.test"), q = url.searchParams.get("q");
    if (!url.pathname.endsWith("/search")) return Response.json({ words: [] });
    asked.push(q!);
    return Response.json(q === "nfl" ? { markets: [{ id: "1", question: "Bills to beat Jets", side_index: 0, outcome: "Polymarket", pays: 1.5 }] } : { markets: [], any_day: "nfl" });
  }));
  render(<CheckClient />);
  fireEvent.change(document.getElementById("check-q")!, { target: { value: "nfl tonight" } });
  fireEvent.click(screen.getByRole("button", { name: "Check" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(NO_DAY_TEXT));
  fireEvent.click(screen.getByRole("button", { name: anyDayLabel("nfl") }));
  expect(await screen.findByText("Bills to beat Jets")).toBeTruthy();
  expect(asked.at(-1)).toBe("nfl");
  expect((document.getElementById("check-q") as HTMLInputElement).value).toBe("nfl");
  expect(screen.queryByTestId("check-any-day")).toBeNull();
});
