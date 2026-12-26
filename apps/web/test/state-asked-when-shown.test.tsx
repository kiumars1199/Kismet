// @vitest-environment jsdom
// Dec 26: every page asked the server for the visitor's saved US state on load, also pages that show no bet (Pricing, Sign up, Log in,
// How it works). It is asked now only once something on the page shows availability.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { AvailabilityProvider, VenueAvailability, useAvailability, type Avail } from "@/components/venues/VenueAvailability";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn() }) }));
const NONE: Avail = { state: null, stateName: null, statuses: null };
const TEXAS: Avail = { state: "TX", stateName: "Texas", statuses: { kalshi: "available", polymarket: "available", polymarket_us: "available", polymarket_intl: "available" } as Avail["statuses"] };
const get = vi.fn(async () => Response.json(TEXAS));
beforeEach(() => { get.mockClear(); vi.stubGlobal("fetch", get); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const quiet = () => new Promise((r) => setTimeout(r, 30));

it("a page that shows no availability (Pricing, Sign up) asks the server nothing", async () => {
  render(<AvailabilityProvider value={NONE}><p>Create your free account</p></AvailabilityProvider>);
  await quiet();
  expect(get).not.toHaveBeenCalled();
});
it("a page that shows it asks once, however many bets are on it, and shows the answer", async () => {
  render(<AvailabilityProvider value={NONE}><VenueAvailability venue="kalshi" /><VenueAvailability venue="kalshi" /><VenueAvailability venue="kalshi" /></AvailabilityProvider>);
  await waitFor(() => expect(screen.getAllByTestId("venue-availability")[0]!.textContent).toContain("Texas"));
  expect(get).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[0]![0 as never]).toBe("/api/state");
});
it("something that shows it appears later (a bet is opened): asked then", async () => {
  const page = (open: boolean) => <AvailabilityProvider value={NONE}><p>list</p>{open && <VenueAvailability venue="kalshi" />}</AvailabilityProvider>;
  const view = render(page(false));
  await quiet();
  expect(get).not.toHaveBeenCalled();
  view.rerender(page(true));
  await waitFor(() => expect(screen.getByTestId("venue-availability").textContent).toContain("Texas"));
  expect(get).toHaveBeenCalledTimes(1);
});
it("the server already knew the state (a signed-in page): nothing is asked, as before", async () => {
  function Shows() { return <p data-testid="s">{useAvailability().stateName}</p>; }
  render(<AvailabilityProvider value={TEXAS}><Shows /></AvailabilityProvider>);
  await quiet();
  expect(screen.getByTestId("s").textContent).toBe("Texas");
  expect(get).not.toHaveBeenCalled();
});
it("no state chosen: says so with the link to choose one", async () => {
  get.mockImplementation(async () => Response.json(NONE));
  render(<AvailabilityProvider value={NONE}><VenueAvailability venue="kalshi" /></AvailabilityProvider>);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
  expect(screen.getByTestId("venue-availability").getAttribute("data-status")).toBe("no-state");
  expect(screen.getByTestId("state-link")).toBeTruthy();
});
