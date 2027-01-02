// @vitest-environment jsdom
// The crash screen (app/global-error.tsx) replaces the whole layout, footer included. It had the disclaimer and not the gambling-help
// line every other page carries (wording read, Jan 1). It imports nothing from the app on purpose, so the number is written out
// there: this keeps it the number in config/helpline.json.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import GlobalError from "@/app/global-error";
import { HELPLINE, helplineLinks } from "@/lib/helpline";

afterEach(cleanup);

it("the crash screen's footer has the disclaimer and the help line, with the number the rest of the site uses", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});   // <html> inside the test's <div>
  render(<GlobalError error={new Error("boom")} reset={() => {}} />);
  const line = screen.getByTestId("crash-helpline");
  expect(line.textContent).toBe(`Gambling problem? Free, confidential help: Call or text ${HELPLINE.number_display}`);
  const link = screen.getByRole("link", { name: `Call or text ${HELPLINE.number_display}` });
  expect(link.getAttribute("href")).toBe(helplineLinks().call);
  expect(line.closest("footer")!.textContent).toContain("Market analytics, not financial advice. Based on past results. 18+.");
});

it("still imports nothing from the app", () => {
  const src = readFileSync(join(process.cwd(), "app/global-error.tsx"), "utf8");
  expect(src.match(/^import .*$/gm)).toEqual(['import { useEffect, useState } from "react";']);
});

it("has a title of its own (it replaces the layout, and the tab showed the bare address)", () => {
  const src = readFileSync(join(process.cwd(), "app/global-error.tsx"), "utf8");
  expect(src).toContain("<head><title>Something went wrong · Kismet</title></head>");
});
