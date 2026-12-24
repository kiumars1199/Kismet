// @vitest-environment jsdom
// The One bet / Parlay switch is on both checkers (Dec 24): it was on Check a bet only, so the parlay page had no way back in its content.
import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CheckSwitch } from "@/components/check/CheckSwitch";

afterEach(cleanup);

describe("CheckSwitch", () => {
  it("on Check a bet: One bet is where you are, Parlay is a link named Check a parlay", () => {
    render(<CheckSwitch on="bet" />);
    const nav = screen.getByRole("navigation", { name: "Check one bet or a parlay" });
    expect(nav.querySelector("[aria-current=page]")?.textContent).toBe("One bet");
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]!.textContent).toBe("Parlay");
    expect(links[0]!.getAttribute("href")).toBe("/check/combo");
    expect(links[0]!.getAttribute("aria-label")).toBe("Check a parlay");
  });
  it("on the parlay checker: Parlay is where you are, One bet is a link named Check a bet", () => {
    render(<CheckSwitch on="parlay" />);
    const nav = screen.getByRole("navigation", { name: "Check one bet or a parlay" });
    expect(nav.querySelector("[aria-current=page]")?.textContent).toBe("Parlay");
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]!.textContent).toBe("One bet");
    expect(links[0]!.getAttribute("href")).toBe("/check");
    expect(links[0]!.getAttribute("aria-label")).toBe("Check a bet");
  });
  it("the two halves read in the same order on both pages", () => {
    const order = (on: "bet" | "parlay") => { const { container } = render(<CheckSwitch on={on} />); const t = [...container.querySelector("nav")!.children].map((c) => c.textContent); cleanup(); return t; };
    expect(order("bet")).toEqual(["One bet", "Parlay"]);
    expect(order("parlay")).toEqual(["One bet", "Parlay"]);
  });
  it("both pages use it", () => {
    const src = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8");
    expect(src("app/check/page.tsx")).toContain('<CheckSwitch on="bet" />');
    expect(src("app/check/combo/page.tsx")).toContain('<CheckSwitch on="parlay" />');
  });
});
