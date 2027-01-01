// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Stat } from "@/components/kit";

afterEach(cleanup);

test("a long amount stays on one line, smaller, so its minus is never left alone", () => {
  for (const v of ["−$10,000", "−$120,000", "−$1,300,000"]) {
    render(<Stat label="Profit / loss" value={v} />);
    expect(screen.getByText(v).className).toContain("whitespace-nowrap");
    expect(screen.getByText(v).className).toContain("max-[409px]:");   // smaller where two tiles across leave it no room
  }
});

test("short numbers and words keep their size, and words may still wrap", () => {
  for (const v of ["−$1,000", "50%", "600 · 300 open"]) {
    render(<Stat label="x" value={v} />);
    expect(screen.getByText(v).className).toContain("text-[26px]");
    expect(screen.getByText(v).className).not.toContain("whitespace-nowrap");
  }
});
