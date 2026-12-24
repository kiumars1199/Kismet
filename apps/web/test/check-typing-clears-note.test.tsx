// @vitest-environment jsdom
// Check a bet at 440 px (Dec 23): a tap on Check with nothing typed did nothing, and after "We can only read Kalshi and Polymarket links"
// the note stayed on screen while the visitor typed something new, as if the new words were refused too.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/me", () => ({ useMe: () => null }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));

import { CheckClient, EMPTY_TEXT } from "@/components/check/CheckClient";
import { unreadLinkText } from "@/lib/check/parse-link";
afterEach(cleanup);

const box = () => screen.getByLabelText("Market link or words");
const check = () => fireEvent.click(screen.getByRole("button", { name: "Check" }));

it("Check with nothing typed says what to type", () => {
  render(<CheckClient />);
  check();
  expect(screen.getByText(EMPTY_TEXT)).toBeTruthy();
});

it("a note about the old words goes away as soon as the words change", () => {
  render(<CheckClient />);
  const link = "https://example.com/foo";
  const note = unreadLinkText(link)!;
  fireEvent.change(box(), { target: { value: link } });
  check();
  expect(screen.getByText(note)).toBeTruthy();
  fireEvent.change(box(), { target: { value: "Lakers" } });
  expect(screen.queryByText(note)).toBeNull();
});

it("the daily-limit card stays while typing (it is not about the words)", () => {
  render(<CheckClient limitedNow />);
  fireEvent.change(box(), { target: { value: "Lakers" } });
  expect(screen.getByTestId("check-upgrade")).toBeTruthy();
});

it("words that find nothing: the note says \"bets\", never \"markets\", and what to type (Dec 24)", async () => {
  const { NO_MATCH_TEXT } = await import("@/components/check/CheckClient");
  const { NOT_OPEN } = await import("@/lib/check/open");
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ markets: [] }), { status: 200 }))));
  render(<CheckClient />);
  fireEvent.change(box(), { target: { value: "zzzz nothing" } });
  check();
  expect(await screen.findByText(NO_MATCH_TEXT)).toBeTruthy();
  for (const t of [NO_MATCH_TEXT, NOT_OPEN]) expect(t).not.toMatch(/market/i);
  vi.unstubAllGlobals();
});
