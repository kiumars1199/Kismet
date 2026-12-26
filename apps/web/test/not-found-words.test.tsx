// @vitest-environment jsdom
// The 404 a visitor lands on from an old shared link said the "market" had "dropped out of the scan": two words the app uses nowhere
// else in front of a bettor (Dec 23). It says "bet" and stops there; both ways out stay.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));
const { default: NotFound } = await import("@/app/not-found");

afterEach(cleanup);

it("says the bet may have closed, in plain words, with both ways out", () => {
  const { container } = render(<NotFound />);
  expect(container.textContent).toContain("The link may be old, or the bet may have closed.");
  expect(container.textContent).not.toMatch(/market|scan/i);
  expect(screen.getByRole("link", { name: "Go to Today" }).getAttribute("href")).toBe("/");
  expect(screen.getByRole("link", { name: "Check a bet" }).getAttribute("href")).toBe("/check");
});
