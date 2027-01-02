// @vitest-environment jsdom
// Check a bet (Dec 24): the daily-limit answer (429) was never read, so the browser kept that request open for as long as the page lived.
// An answer the page doesn't read is now let go; one it does read (a result) is left alone.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const params = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(params.value) }));
vi.mock("@/lib/me", () => ({ useMe: () => null }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));

import { CheckClient } from "@/components/check/CheckClient";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); params.value = ""; });

function answer(status: number, body: unknown) {
  const res = new Response(JSON.stringify(body), { status });
  const cancel = vi.spyOn(res.body!, "cancel");
  return { res, cancel };
}
const stub = (by: (url: string) => Response) => vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(url === "/api/check/examples" ? new Response(JSON.stringify({ words: [] })) : by(url))));

for (const [status, shows] of [[429, "check-upgrade"], [404, "check-missing"]] as const) {
  it(`a bet opened by link, answered ${status}: the card shows and the unread answer is let go`, async () => {
    params.value = "m=6640103&side=0";
    const a = answer(status, { error: "x" });
    stub(() => a.res);
    render(<CheckClient />);
    await waitFor(() => expect(screen.getByTestId(shows)).toBeTruthy());
    expect(a.cancel).toHaveBeenCalledTimes(1);
  });
}

it("a search the server refuses: its answer is let go too", async () => {
  const a = answer(429, { error: "slow down" });
  stub(() => a.res);
  render(<CheckClient />);
  fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: "lakers" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
  await waitFor(() => expect(a.cancel).toHaveBeenCalledTimes(1));
});

it("a search that works is read, not cancelled", async () => {
  const a = answer(200, { markets: [{ id: "1", question: "Lakers vs. Celtics", side_index: 0, outcome: "Lakers", pays: 1.4 }] });
  stub(() => a.res);
  render(<CheckClient />);
  fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: "lakers" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
  await waitFor(() => expect(screen.getByText("Lakers vs. Celtics")).toBeTruthy());
  expect(a.cancel).not.toHaveBeenCalled();
});

it("a pasted link's 404 is read: it says when the game has started (Jan 2)", async () => {
  const a = answer(404, { code: "started" });
  stub(() => a.res);
  render(<CheckClient />);
  fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: "https://kalshi.com/markets/kxnhlgame/nhl-game/kxnhlgame-26dec29carpit" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check" })); });
  await waitFor(() => expect(screen.getByTestId("check-missing").textContent).toBe("That game has started. Kismet checks bets before the game only."));
  expect(a.cancel).not.toHaveBeenCalled();
});
