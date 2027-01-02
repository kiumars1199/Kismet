// @vitest-environment jsdom
// Rule 3: the basis is one tap away. The proof line's definition ("Testing: ...", "About N events needed") used to live
// only in a title= attribute, which touch devices and keyboards can't reach. The dotted live line is now a toggle.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ProofLine } from "./ProofLine";
import type { Proof } from "@/lib/proof";

afterEach(cleanup);
// T-hon1: the line is live-only (the backtest priced at mids nobody could buy), so test and needs are always null
const p: Proof = { test: null, live: "Live since Nov 17: 60 settled bets; we gave them 85% on average, 75% won, a return of -3%.",
  line: "", help: "Live: every best bet since Nov 17, graded at the asking price plus the fee. About 22 events needed to judge.", needs: null, settled: 60, liveRoi: -3, enough: false };

describe("ProofLine help", () => {
  it("is closed to start: the toggle says so and the definition is in the page but hidden (aria-controls always points at it)", () => {
    render(<ProofLine p={p} />);
    const t = screen.getByTestId("proof-live");
    expect(t.getAttribute("role")).toBe("button");
    expect(t.getAttribute("aria-expanded")).toBe("false");
    expect(t.tabIndex).toBe(0);
    const help = screen.getByTestId("proof-help");
    expect(help.hasAttribute("hidden")).toBe(true);
    expect(help.id).toBe(t.getAttribute("aria-controls"));
  });
  it("a tap opens the definition as visible text, wired with aria-controls; a second tap closes it", () => {
    render(<ProofLine p={p} />);
    const t = screen.getByTestId("proof-live");
    fireEvent.click(t);
    expect(t.getAttribute("aria-expanded")).toBe("true");
    const help = screen.getByTestId("proof-help");
    expect(help.textContent).toContain("About 22 events needed");
    expect(help.hasAttribute("hidden")).toBe(false);
    expect(help.id).toBe(t.getAttribute("aria-controls"));
    fireEvent.click(t);
    expect(screen.getByTestId("proof-help").hasAttribute("hidden")).toBe(true);
    expect(t.getAttribute("aria-expanded")).toBe("false");
  });
  it("Enter and Space toggle it from the keyboard; Escape closes it", () => {
    render(<ProofLine p={p} />);
    const t = screen.getByTestId("proof-live");
    fireEvent.keyDown(t, { key: "Enter" });
    expect(screen.getByTestId("proof-help")).toBeTruthy();
    fireEvent.keyDown(t, { key: "Escape" });
    expect(screen.getByTestId("proof-help").hasAttribute("hidden")).toBe(true);
    fireEvent.keyDown(t, { key: " " });
    expect(screen.getByTestId("proof-help").hasAttribute("hidden")).toBe(false);
  });
  it("Escape is swallowed (preventDefault) only while the help is open, so a drawer behind it stays; closed, it passes through", () => {
    render(<ProofLine p={p} />);
    const t = screen.getByTestId("proof-live");
    expect(fireEvent.keyDown(t, { key: "Escape" })).toBe(true);   // closed: not prevented, the drawer may close
    fireEvent.click(t);
    expect(fireEvent.keyDown(t, { key: "Escape" })).toBe(false);  // open: prevented, only the help closes
  });
  it("keeps the dotted look and the hover title, and prints no backtest half", () => {
    const { container } = render(<ProofLine p={p} />);
    expect(screen.getByTestId("proof-live").className).toContain("decoration-dotted");
    expect(container.querySelector("p")!.getAttribute("title")).toBe(p.help);
    expect(screen.queryByTestId("proof-test")).toBeNull();
  });
  it("each line has its own id, so two on one page don't collide", () => {
    render(<><ProofLine p={p} testId="a" /><ProofLine p={p} testId="b" liveOnly /></>);
    const [x, y] = screen.getAllByTestId("proof-live");
    expect(x!.getAttribute("aria-controls")).not.toBe(y!.getAttribute("aria-controls"));
  });
});
