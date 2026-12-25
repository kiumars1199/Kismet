// @vitest-environment jsdom
// Dec 25: a failed request for the closest games said "No game fits these filters at all right now". Nobody had looked.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));

import { Closest } from "@/components/screener/Closest";
import { KalshiNearest } from "@/components/screener/KalshiNearest";
import { defaultState } from "@/lib/filters/state";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const empty = () => new Response(JSON.stringify({ rows: [] }), { status: 200 });
const state = { ...defaultState(), topics: ["nba"] } as never;

describe.each([["Closest", Closest], ["KalshiNearest", KalshiNearest]] as const)("%s", (name, C) => {
  it("a failed request says so; Try again looks again", async () => {
    let down = true;
    vi.stubGlobal("fetch", vi.fn(async () => (down ? new Response("{}", { status: 503 }) : empty())));
    render(<C state={state} />);
    await screen.findByTestId("nearest-failed");
    expect(screen.queryByTestId("closest-none")).toBeNull();
    down = false;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });
    expect(screen.queryByTestId("nearest-failed")).toBeNull();
    if (name === "Closest") expect(screen.queryByTestId("closest-none")).not.toBeNull();   // now it has looked
  });
});
