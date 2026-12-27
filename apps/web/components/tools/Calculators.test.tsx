// @vitest-environment jsdom
// Dec 27: "Bet size" started with no fee and "Several bets" could not count one, while the other calculators start on Kalshi's.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_PROFILE } from "@/lib/repo/types";

vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => DEFAULT_PROFILE }));
const { Calculators } = await import("./Calculators");
afterEach(cleanup);
const open = (tab: string) => { render(<Calculators />); fireEvent.click(screen.getByRole("tab", { name: tab })); };
const pickNoFee = (label: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: "0:none" } });

it("Several bets: Kalshi's fee is taken out, unless no fee is picked", () => {
  open("Several bets");
  // $100 at 50% with a 55% chance, and $100 at 30% with a 36% chance
  expect(screen.getByText("+$20.67")).toBeTruthy();
  expect(screen.getByText(/^After the site's fee\./)).toBeTruthy();
  pickNoFee("Site and its fee");
  expect(screen.getByText("+$30")).toBeTruthy();
  expect(screen.getByText(/^Before fees\./)).toBeTruthy();
});

it("Bet size: the same", () => {
  open("Bet size");
  expect(screen.getByTestId("full-kelly").textContent).toBe("17%");
  pickNoFee("Fee");
  expect(screen.getByTestId("full-kelly").textContent).toBe("20%");
});
