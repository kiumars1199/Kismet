// @vitest-environment jsdom
// Finishing setup with no connection (Dec 24): the save failed and the page still moved on, onto the browser's own "no internet" page.
// It now stays, says so, and the same button works once the connection is back.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
let failSave = false;
const patch = vi.fn(async () => { if (failSave) throw new TypeError("Failed to fetch"); return { favorite_topics: [] }; });
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/repo", () => ({ DEMO_MODE: true, repoReady: Promise.resolve(), isRepoReady: () => true, getRepo: () => ({ profile: { patch }, profileSnapshot: () => ({ onboarded_at: null, default_stake_usd: 25 }) }) }));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => ({ favorite_topics: [], default_stake_usd: 25 }), useRepoReady: () => true }));
vi.mock("@/components/settings/TopicsPicker", () => ({ TopicsPicker: () => null }));

const { Onboarding, OFFLINE_TEXT } = await import("@/components/onboarding/Onboarding");
const online = (on: boolean) => Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => on });
afterEach(() => { cleanup(); online(true); failSave = false; replace.mockClear(); patch.mockClear(); });

describe("Onboarding with no connection", () => {
  it("Skip setup: stays, says so, saves nothing, and works on the next tap once back online", async () => {
    online(false);
    render(<Onboarding next="/account" />);
    const skip = screen.getByRole("button", { name: "Skip setup" }) as HTMLButtonElement;
    await act(async () => { fireEvent.click(skip); });
    expect(screen.getByRole("alert").textContent).toBe(OFFLINE_TEXT);
    expect(patch).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(skip.disabled).toBe(false);

    online(true);
    await act(async () => { fireEvent.click(skip); });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/account");
    expect(screen.queryByText(OFFLINE_TEXT)).toBeNull();
  });

  it("the line goes by itself when the connection is back (Jan 2: it stayed, and followed to the other steps)", async () => {
    online(false);
    render(<Onboarding next="/account" />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Skip setup" })); });
    expect(screen.getByRole("alert").textContent).toBe(OFFLINE_TEXT);
    online(true);
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(screen.queryByText(OFFLINE_TEXT)).toBeNull();
    expect(replace).not.toHaveBeenCalled();   // nothing was sent for them: the next tap is theirs
  });

  it("the connection goes while saving: stays, says so, and the button works again", async () => {
    render(<Onboarding next="/account" />);
    const skip = screen.getByRole("button", { name: "Skip setup" }) as HTMLButtonElement;
    failSave = true;
    patch.mockImplementationOnce(async () => { online(false); throw new TypeError("Failed to fetch"); });
    await act(async () => { fireEvent.click(skip); });
    expect(screen.getByRole("alert").textContent).toBe(OFFLINE_TEXT);
    expect(replace).not.toHaveBeenCalled();
    expect(skip.disabled).toBe(false);

    online(true); failSave = false;
    await act(async () => { fireEvent.click(skip); });
    expect(replace).toHaveBeenCalledWith("/account");
  });

  it("a save that fails while online still moves on, as before (setup can be changed in Settings)", async () => {
    failSave = true;
    render(<Onboarding next="/account" />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Skip setup" })); });
    expect(replace).toHaveBeenCalledWith("/account");
  });
});
