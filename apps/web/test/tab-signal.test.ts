// @vitest-environment jsdom
// lib/auth/tab-signal.ts: a tab left open learns that another tab of the browser loaded for a different account (Dec 27).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announceAccount, announceSave, onAccountElsewhere, onSavedElsewhere, TAB_ACCOUNT_KEY, TAB_SAVED_KEY } from "@/lib/auth/tab-signal";

const fromOtherTab = (newValue: string | null, oldValue: string | null, key = TAB_ACCOUNT_KEY) =>
  window.dispatchEvent(new StorageEvent("storage", { key, newValue, oldValue }));
const visibility = (v: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
  document.dispatchEvent(new Event("visibilitychange"));
};
beforeEach(() => { window.localStorage.clear(); visibility("visible"); });
afterEach(() => vi.restoreAllMocks());

describe("announceAccount", () => {
  it("notes signed out, or the start of the account's id, never the whole id", () => {
    announceAccount(null);
    expect(window.localStorage.getItem(TAB_ACCOUNT_KEY)).toBe("out");
    announceAccount("0123456789abcdef-rest-of-the-id");
    expect(window.localStorage.getItem(TAB_ACCOUNT_KEY)).toBe("in:01234567");
  });
  it("writes nothing when the note is already right, so tabs that agree stay silent", () => {
    announceAccount("0123456789");
    const set = vi.spyOn(Storage.prototype, "setItem");
    announceAccount("0123456789");
    expect(set).not.toHaveBeenCalled();
  });
  it("storage switched off: no error", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
    expect(() => announceAccount("x")).not.toThrow();
  });
});

describe("onAccountElsewhere", () => {
  it("calls back when another tab's note changed, and not for other keys, the same value, or a cleared store", () => {
    const fn = vi.fn();
    const stop = onAccountElsewhere(fn);
    fromOtherTab("in:01234567", "out");
    expect(fn).toHaveBeenCalledTimes(1);
    fromOtherTab("in:01234567", "in:01234567");
    fromOtherTab("x", "y", "something-else");
    fromOtherTab(null, "in:01234567");
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
    fromOtherTab("out", "in:01234567");
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("a tab in the background waits until it is looked at, then asks once", () => {
    const fn = vi.fn();
    const stop = onAccountElsewhere(fn);
    visibility("hidden");
    fromOtherTab("in:01234567", "out");
    fromOtherTab("out", "in:01234567");
    expect(fn).not.toHaveBeenCalled();
    visibility("visible");
    expect(fn).toHaveBeenCalledTimes(1);
    visibility("hidden"); visibility("visible");   // nothing new since: not asked again
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
  });
});

// Dec 29: a bet saved in a second tab was missing from My list in the first for up to 10 minutes.
describe("onSavedElsewhere", () => {
  const savedThere = (note: string, heard = true) => {   // `heard` false: a phone stopped this tab, so the browser's event never reached it
    const oldValue = window.localStorage.getItem(TAB_SAVED_KEY);
    window.localStorage.setItem(TAB_SAVED_KEY, note);
    if (heard) fromOtherTab(note, oldValue, TAB_SAVED_KEY);
  };
  it("reads again at once in a tab on screen, once for each save there, and never for its own", () => {
    const fn = vi.fn();
    const stop = onSavedElsewhere(fn);
    announceSave();
    visibility("hidden"); visibility("visible");
    expect(fn).not.toHaveBeenCalled();
    savedThere("1:a");
    expect(fn).toHaveBeenCalledTimes(1);
    visibility("hidden"); visibility("visible");
    expect(fn).toHaveBeenCalledTimes(1);
    savedThere("2:b");
    expect(fn).toHaveBeenCalledTimes(2);
    stop();
    savedThere("3:c");
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it("a tab in the background reads again when it is looked at, even when it heard nothing", () => {
    const fn = vi.fn();
    const stop = onSavedElsewhere(fn);
    visibility("hidden");
    savedThere("4:d", false);
    savedThere("5:e", false);
    expect(fn).not.toHaveBeenCalled();
    visibility("visible");
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
  });
  it("its own save doesn't hide one from another tab that it has not read yet", () => {
    const fn = vi.fn();
    const stop = onSavedElsewhere(fn);
    visibility("hidden");
    savedThere("6:f", false);
    announceSave();   // an alert that went off here, in the background
    visibility("visible");
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
  });
  it("storage switched off: no error", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("denied"); });
    expect(() => { announceSave(); onSavedElsewhere(() => {})(); }).not.toThrow();
  });
});
