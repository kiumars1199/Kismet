// @vitest-environment jsdom
// Check a bet opened as a blank box (Dec 24). "Try: NBA NFL Hockey": one tap puts the word in the box and searches it. The row is there
// (empty) before the words arrive, so nothing moves; it goes once there are results; a bet opened by link never asks for it.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const params = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(params.value) }));
vi.mock("@/lib/me", () => ({ useMe: () => null }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));

import { CheckClient, EXAMPLES_LABEL, NO_MATCH_TEXT } from "@/components/check/CheckClient";

let calls: string[] = [];
beforeEach(() => {
  calls = []; params.value = "";
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    calls.push(url);
    if (url === "/api/check/examples") return Promise.resolve(new Response(JSON.stringify({ words: ["NBA", "NFL", "Hockey", "Extra"] }), { status: 200 }));
    if (url.startsWith("/api/check/search")) return Promise.resolve(new Response(JSON.stringify({ markets: [{ id: "1", question: "Lakers vs. Celtics", side_index: 0, outcome: "Lakers", pays: 1.4 }] }), { status: 200 }));
    return Promise.resolve(new Response("{}", { status: 404 }));
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows up to three words, and a tap searches that word", async () => {
  render(<CheckClient />);
  expect(screen.getByTestId("check-examples").textContent).toBe("");   // the row holds its place before the words arrive
  await waitFor(() => expect(screen.getByRole("button", { name: "NBA" })).toBeTruthy());
  expect(screen.getByText(EXAMPLES_LABEL)).toBeTruthy();
  expect(screen.getByTestId("check-examples").querySelectorAll("button")).toHaveLength(3);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "NFL" })); });
  expect((screen.getByLabelText("Bet link or words") as HTMLInputElement).value).toBe("NFL");
  await waitFor(() => expect(screen.getByText("Lakers vs. Celtics")).toBeTruthy());
  expect(calls.filter((u) => u.startsWith("/api/check/search"))).toEqual([`/api/check/search?${new URLSearchParams({ q: "NFL", kalshi: "1" })}`]);
  expect(screen.queryByTestId("check-examples")).toBeNull();          // results are on screen: the chips are gone
});

it("no words from the server: an empty row, no label", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ words: [] }), { status: 200 }))));
  render(<CheckClient />);
  await act(async () => { await Promise.resolve(); });
  expect(screen.getByTestId("check-examples").textContent).toBe("");
});

it("the server is down: the box still works, no chips", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
  render(<CheckClient />);
  await act(async () => { await Promise.resolve(); });
  expect(screen.getByTestId("check-examples").textContent).toBe("");
  expect(screen.getByRole("button", { name: "Check" })).toBeTruthy();
});

it("the daily-limit card: no chips are asked for or shown", async () => {
  render(<CheckClient limitedNow />);
  await act(async () => { await Promise.resolve(); });
  expect(calls).not.toContain("/api/check/examples");
  expect(screen.queryByTestId("check-examples")).toBeNull();
});

it("a bet opened by its link: no chips are asked for or shown", async () => {
  params.value = "m=6417673&side=0";
  render(<CheckClient />);
  await act(async () => { await Promise.resolve(); });
  expect(calls).not.toContain("/api/check/examples");
  expect(screen.queryByTestId("check-examples")).toBeNull();
});

// Dec 26: the line above the box says "Paste a Kalshi or Polymarket link", and the box under it said "Kalshi link, team or topic":
// read together, a Polymarket link looked like it would not work there. It does. The box names no site.
it("the box's hint names no single site: both kinds of link work in it", () => {
  render(<CheckClient />);
  const hint = (screen.getByRole("textbox") as HTMLInputElement).placeholder;
  expect(hint).toBe("Team, topic or a link");
  expect(hint).not.toMatch(/Kalshi|Polymarket/);
});

// Dec 27: a search that matched nothing said "Try a team or a topic" with the examples gone: a dead end. They are under the message.
it("nothing matched: the examples are offered again under the message, and a tap searches that word", async () => {
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    calls.push(url);
    if (url === "/api/check/examples") return Promise.resolve(new Response(JSON.stringify({ words: ["NBA", "NFL", "Hockey"] }), { status: 200 }));
    if (url.startsWith("/api/check/search")) {
      const hit = new URLSearchParams(url.split("?")[1]).get("q") === "NBA";
      return Promise.resolve(new Response(JSON.stringify({ markets: hit ? [{ id: "1", question: "Lakers vs. Celtics", side_index: 0, outcome: "Lakers", pays: 1.4 }] : [] }), { status: 200 }));
    }
    return Promise.resolve(new Response("{}", { status: 404 }));
  }));
  render(<CheckClient />);
  await waitFor(() => expect(screen.getByRole("button", { name: "NBA" })).toBeTruthy());
  fireEvent.change(screen.getByLabelText("Bet link or words"), { target: { value: "zzqq" } });
  await act(async () => { fireEvent.submit(screen.getByLabelText("Bet link or words").closest("form")!); });
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(NO_MATCH_TEXT));
  expect(screen.queryByTestId("check-examples")).toBeNull();                       // the first screen's row is gone
  const again = screen.getByTestId("check-examples-again");
  expect(again.querySelectorAll("button")).toHaveLength(3);
  expect(again.compareDocumentPosition(screen.getByRole("alert")) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();   // under the message
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "NBA" })); });
  await waitFor(() => expect(screen.getByText("Lakers vs. Celtics")).toBeTruthy());
  expect(screen.queryByTestId("check-examples-again")).toBeNull();                 // results are on screen: gone again
  expect(screen.queryByRole("alert")).toBeNull();
});

it("another problem (nothing typed) offers no examples under it", async () => {
  render(<CheckClient />);
  await waitFor(() => expect(screen.getByRole("button", { name: "NBA" })).toBeTruthy());
  await act(async () => { fireEvent.submit(screen.getByLabelText("Bet link or words").closest("form")!); });
  await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  expect(screen.queryByTestId("check-examples-again")).toBeNull();
});
