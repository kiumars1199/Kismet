// @vitest-environment jsdom
// Every deploy replaces the site's script files. A tab opened before it asks for an old one the first time it goes to a page it has not
// shown yet: the visitor landed on "Something went wrong on our side", and "Try again" failed again (Dec 25). The page now reloads
// itself once, and says what happened when that is not possible.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/pricing", unstable_rethrow: () => {} }));
const { Boundary, staleBuild, mayReloadNow, UPDATED_TITLE, UPDATED_TEXT } = await import("@/components/shell/PageError");

const chunkError = () => Object.assign(new Error("Loading chunk 2364 failed.\n(error: https://kismetodds.com/_next/static/chunks/2364.dba9.js)"), { name: "ChunkLoadError" });
function Throws({ error }: { error: Error }): never { throw error; }
const reload = vi.fn();
const online = (on: boolean) => Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => on });
beforeEach(() => {
  reload.mockClear(); sessionStorage.clear(); online(true);
  Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, reload } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const show = (error: Error) => act(async () => { render(<Boundary path="/pricing"><Throws error={error} /></Boundary>); });

describe("which errors are a missing script file", () => {
  it.each([
    ["webpack's own", chunkError()],
    ["by message only", new Error("Loading chunk app/pricing/page failed.")],
    ["a style file", new Error("Loading CSS chunk 12 failed.")],
    ["Chrome's module import", new TypeError("Failed to fetch dynamically imported module: https://kismetodds.com/_next/x.js")],
    ["Firefox's", new TypeError("error loading dynamically imported module")],
    ["Safari's", new TypeError("Importing a module script failed.")],
  ])("%s", (_n, e) => { expect(staleBuild(e)).toBe(true); });
  it.each([
    ["a bug in a page", new TypeError("Cannot read properties of undefined (reading 'rehydrate')")],
    ["a failed request", new TypeError("Failed to fetch")],
    ["nothing", null],
    ["a string", "ChunkLoad"],
  ])("not: %s", (_n, e) => { expect(staleBuild(e)).toBe(false); });
});

describe("the page after a missing script file", () => {
  it("reloads by itself, and says so meanwhile", async () => {
    await show(chunkError());
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("Getting the latest version…");
    expect(screen.queryByText("Something went wrong on our side")).toBeNull();
  });
  it("does not reload a second time within a minute: it says what happened, and its button reloads", async () => {
    await show(chunkError());
    cleanup(); reload.mockClear();
    await show(chunkError());
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole("heading").textContent).toBe(UPDATED_TITLE);
    expect(screen.getByText(UPDATED_TEXT)).toBeTruthy();
    expect(screen.queryByText("Something went wrong on our side")).toBeNull();
    screen.getByRole("button", { name: "Reload" }).click();
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("with no connection it does not reload (that would swap the page for the browser's own): the Reload screen", async () => {
    online(false);
    await show(chunkError());
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
  });
  it("where nothing can be remembered (storage refused) it does not reload by itself: no loop", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("refused", "SecurityError"); });
    await show(chunkError());
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
  });
  it("any other error is the screen it always was, with Try again", async () => {
    await show(new TypeError("Cannot read properties of undefined"));
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole("heading").textContent).toBe("Something went wrong on our side");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("once a minute", () => {
  it("yes, then no for a minute, then yes again", () => {
    const t = 1_800_000_000_000;
    expect(mayReloadNow(t)).toBe(true);
    expect(mayReloadNow(t + 5_000)).toBe(false);
    expect(mayReloadNow(t + 59_000)).toBe(false);
    expect(mayReloadNow(t + 61_000)).toBe(true);
  });
});
