// @vitest-environment jsdom
// AUDIT run 3 fail 2: repeated "Skip setup" clicks each started a save and a navigation. Skip is enabled once
// hydrated and runs once.
import { act, fireEvent, render, screen, cleanup } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const replace = vi.fn();
const patch = vi.fn(async () => ({ favorite_topics: [] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/repo", () => ({ DEMO_MODE: true, repoReady: Promise.resolve(), isRepoReady: () => true, getRepo: () => ({ profile: { patch }, profileSnapshot: () => ({ onboarded_at: null, default_stake_usd: 25 }) }) }));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => ({ favorite_topics: [], default_stake_usd: 25 }), useRepoReady: () => true }));
vi.mock("@/components/settings/TopicsPicker", () => ({ TopicsPicker: () => null }));

const { Onboarding, OPENING, SETTLE_MS } = await import("./Onboarding");

describe("Onboarding Skip setup", () => {
  it("is enabled after mount and saves and navigates once however often it is clicked", async () => {
    render(<Onboarding next="/account" />);
    const skip = screen.getByRole("button", { name: "Skip setup" }) as HTMLButtonElement;
    expect(skip.disabled).toBe(false);
    await act(async () => { fireEvent.click(skip); fireEvent.click(skip); fireEvent.click(skip); });
    expect(patch).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/account");
    expect(skip.disabled).toBe(true);
  });
});

// Dec 23: step 2 opened with "Take the price shown / Set my own price", whose answer nothing on the site read
describe("Onboarding step 2", () => {
  it("asks only what the site uses: the payout and the usual amount", () => {
    render(<Onboarding />);
    fireEvent.click(screen.getAllByRole("button", { name: "Next" }).at(-1)!);
    expect(screen.getAllByRole("group").map((g) => g.querySelector("legend")!.textContent)).toEqual(["What kind of bets do you like?", "How much do you usually bet?"]);
  });
});

// Dec 24: on a slow phone the last button only dimmed for a second or two while setup saved and Today loaded
describe("Onboarding, a fast double tap on Next (Jan 1)", () => {
  it("opens the next step only: the second tap does not jump a step or finish setup", async () => {
    cleanup();   // earlier renders in this file stay mounted
    history.replaceState(null, "", "/onboarding");
    patch.mockClear();
    render(<Onboarding />);
    const main = () => screen.getAllByRole("button").at(-1) as HTMLButtonElement;
    fireEvent.click(main()); fireEvent.click(main());
    expect(screen.getByRole("heading", { name: "How do you bet?" })).toBeTruthy();
    expect(main().textContent).toBe("Next");
    await act(async () => { await new Promise((r) => setTimeout(r, SETTLE_MS + 30)); });
    fireEvent.click(main()); fireEvent.click(main());
    expect(screen.getByRole("heading", { name: "How Kismet works" })).toBeTruthy();
    expect(main().textContent).toBe("Show my list");
    expect(patch, "setup was not finished by the second tap").not.toHaveBeenCalled();
    await act(async () => { await new Promise((r) => setTimeout(r, SETTLE_MS + 30)); });
    expect(main().disabled).toBe(false);
  });
});

describe("Onboarding last step", () => {
  it("\"Show my list\" says it is opening the list while it works, and can't be tapped twice", async () => {
    history.replaceState(null, "", "/onboarding");
    patch.mockClear();
    patch.mockImplementationOnce(() => new Promise(() => {}));   // the save never answers: the working state stays on screen
    render(<Onboarding />);
    const main = () => screen.getAllByRole("button").at(-1) as HTMLButtonElement;
    // one step at a time, as a person taps: Next takes no second tap for a moment after a step opens (Jan 1)
    const step = async () => { fireEvent.click(main()); await act(async () => { await new Promise((r) => setTimeout(r, SETTLE_MS + 30)); }); };
    await step(); await step();
    expect(main().textContent).toBe("Show my list");
    await act(async () => { fireEvent.click(main()); });
    expect(main().textContent).toBe(OPENING);
    expect(main().disabled).toBe(true);
    await act(async () => { fireEvent.click(main()); });
    expect(patch).toHaveBeenCalledTimes(1);
  });

  // Jan 2: "Skip setup" with no connection stays on the page, but had already armed the tour. The steps were then done properly, and
  // the tour ran over the list of someone who had just finished setup.
  it("a finished setup calls off a tour left armed by a skip that could not go through; a skip arms it", async () => {
    history.replaceState(null, "", "/onboarding");
    localStorage.setItem("me:v1:tour", "1");
    patch.mockClear();
    patch.mockImplementationOnce(() => new Promise(() => {}));
    render(<Onboarding />);
    const main = () => screen.getAllByRole("button").at(-1) as HTMLButtonElement;
    const step = async () => { fireEvent.click(main()); await act(async () => { await new Promise((r) => setTimeout(r, SETTLE_MS + 30)); }); };
    await step(); await step();
    await act(async () => { fireEvent.click(main()); });
    expect(localStorage.getItem("me:v1:tour")).toBeNull();
    cleanup();
    patch.mockImplementationOnce(() => new Promise(() => {}));
    render(<Onboarding />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Skip setup" })); });
    expect(localStorage.getItem("me:v1:tour")).toBe("1");
    localStorage.removeItem("me:v1:tour");
  });
});
