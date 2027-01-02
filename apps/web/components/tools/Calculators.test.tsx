// @vitest-environment jsdom
// Dec 27: "Bet size" started with no fee and "Several bets" could not count one, while the other calculators start on Kalshi's.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_PROFILE } from "@/lib/repo/types";

let profile = DEFAULT_PROFILE;
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => profile }));
const { Calculators } = await import("./Calculators");
const { forgetKept } = await import("./kept");
afterEach(() => { cleanup(); forgetKept(); profile = DEFAULT_PROFILE; });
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

it("Bet size: the betting money and part saved in Settings, also when the account loads after the tap; what is typed here stays", () => {
  const { rerender } = render(<Calculators />);
  fireEvent.click(screen.getByRole("tab", { name: "Bet size" }));
  const money = () => (screen.getByLabelText("Betting money") as HTMLInputElement).value;
  expect(money()).toBe("1000");
  profile = { ...DEFAULT_PROFILE, bankroll_usd: 250, kelly_fraction: 0.1 };
  rerender(<Calculators />);
  expect(money()).toBe("250");
  expect(screen.getByText(/^Using .*10%/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Betting money"), { target: { value: "300" } });
  profile = { ...profile, bankroll_usd: 500 };
  rerender(<Calculators />);
  expect(money()).toBe("300");
});

it("Fee: Kalshi's total is rounded up to the next cent, Polymarket's isn't", () => {
  open("Fee");
  expect(screen.getAllByText("$1.75")).toHaveLength(1);   // 100 shares at 50%: exact, no cent added
  fireEvent.change(screen.getByLabelText("Shares"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Price (%)"), { target: { value: "20" } });
  expect(screen.getByText("$0.12")).toBeTruthy();   // $0.112
  expect(screen.getByText("$2.12")).toBeTruthy();
  expect(screen.getByText(/Kalshi rounds the total up/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Site and its fee"), { target: { value: [...screen.getByLabelText<HTMLSelectElement>("Site and its fee").options].find((o) => o.label.startsWith("Polymarket"))!.value } });
  expect(screen.queryByText(/Kalshi rounds the total up/)).toBeNull();
});

it("Fee: the cost, the fee and the total add up over $100 too", () => {
  open("Fee");
  fireEvent.change(screen.getByLabelText("Shares"), { target: { value: "300" } });
  const text = document.body.textContent ?? "";
  expect(text).toContain("$150");
  expect(text).toContain("$5.25");
  expect(text).toContain("$155.25");
});

it("what was typed is still there after another calculator, and after leaving the page and coming back (Dec 28)", () => {
  open("Fee");
  fireEvent.change(screen.getByLabelText("Shares"), { target: { value: "10" } });
  fireEvent.click(screen.getByRole("tab", { name: "Payout" }));
  fireEvent.click(screen.getByRole("tab", { name: "Fee" }));
  expect((screen.getByLabelText("Shares") as HTMLInputElement).value).toBe("10");
  cleanup();
  render(<Calculators />);
  expect(screen.getByRole("tab", { name: "Fee" }).getAttribute("aria-selected")).toBe("true");
  expect((screen.getByLabelText("Shares") as HTMLInputElement).value).toBe("10");
});

it("Bet size at $0: names the fee when only the fee lifts the price over the win chance (Dec 30)", () => {
  open("Bet size");
  fireEvent.change(screen.getByLabelText("Win chance (%)"), { target: { value: "51" } });
  expect(screen.getByText("With the fee, the price is not below your win chance, so the formula gives $0.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Win chance (%)"), { target: { value: "40" } });
  expect(screen.getByText("The price is not below your win chance, so the formula gives $0.")).toBeTruthy();
});

it("Average return: says the result comes from the chance typed in, not from past bets (Jan 1)", () => {
  open("Average return");
  expect(screen.getByText(/it won as often as you typed/)).toBeTruthy();
  expect(screen.queryByText(/past bets/)).toBeNull();
});
