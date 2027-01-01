// @vitest-environment jsdom
// The 500 screen is part of the layout's code since Dec 24 (components/shell/PageError.tsx), not app/error.tsx: it must still do what Next's did.
import { existsSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { notFound, redirect } from "next/navigation";
import { Component, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Boundary } from "@/components/shell/PageError";

let boom: (() => void) | null = null;
const Page = () => { boom?.(); return <p>the page</p>; };
class Outer extends Component<{ children: ReactNode }, { got: string | null }> {
  state = { got: null as string | null };
  static getDerivedStateFromError(e: Error & { digest?: string }) { return { got: e.digest ?? e.message }; }
  render() { return this.state.got ? <p>outer: {this.state.got}</p> : this.props.children; }
}
beforeEach(() => { boom = null; vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("PageError", () => {
  it("shows the screen when a page breaks; Try again brings the page back", () => {
    boom = () => { throw new Error("broken"); };
    render(<Boundary path="/a"><Page /></Boundary>);
    expect(screen.getByRole("heading").textContent).toBe("Something went wrong on our side");
    boom = null;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("the page")).toBeTruthy();
  });
  it("its heading takes the focus the broken page took with it, so it is read out and a keyboard starts there (Jan 1)", () => {
    boom = () => { throw new Error("broken"); };
    render(<Boundary path="/a"><Page /></Boundary>);
    expect(document.activeElement).toBe(screen.getByRole("heading"));
    expect(screen.getByRole("heading").getAttribute("tabindex")).toBe("-1");   // focusable by the page, not a stop on the way round
  });
  it("someone whose focus is outside the page (the header, the bar) keeps their place, and is told instead", () => {
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();
    boom = () => { throw new Error("broken"); };
    render(<Boundary path="/a"><Page /></Boundary>);
    expect(document.activeElement).toBe(outside);
    expect(screen.getByRole("alert").textContent).toBe("Something went wrong on our side");
    outside.remove();
    cleanup();
    render(<Boundary path="/a"><Page /></Boundary>);   // focus nowhere: the heading takes it, and nothing is said twice
    expect(document.activeElement).toBe(screen.getByRole("heading"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("Try again asks the server for the page again: what it sent the first time is the failure itself", () => {
    const refresh = vi.fn();
    boom = () => { throw new Error("broken"); };
    render(<AppRouterContext.Provider value={{ refresh } as never}><Boundary path="/a"><Page /></Boundary></AppRouterContext.Provider>);
    boom = null;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText("the page")).toBeTruthy();
  });
  it("going to another page leaves the error behind", () => {
    boom = () => { throw new Error("broken"); };
    const { rerender } = render(<Boundary path="/a"><Page /></Boundary>);
    boom = null;
    rerender(<Boundary path="/b"><Page /></Boundary>);
    expect(screen.getByText("the page")).toBeTruthy();
  });
  it.each([["a redirect", () => redirect("/login"), "NEXT_REDIRECT"], ["a missing page", () => notFound(), "NEXT_HTTP_ERROR_FALLBACK"]] as const)("leaves %s to Next", (_n, go, digest) => {
    boom = go;
    render(<Outer><Boundary path="/a"><Page /></Boundary></Outer>);
    expect(screen.getByText(/^outer:/).textContent).toContain(digest);
  });
  it("app/error.tsx doesn't come back: Next would load it as a file of its own on every visit, and a late one made React draw the page twice", () => {
    expect(existsSync("app/error.tsx")).toBe(false);
  });
});
