// @vitest-environment jsdom
// AUDIT run 3 fail 2: repeated "Skip setup" clicks each started a save and a navigation. Skip is enabled once
// hydrated and runs once.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const replace = vi.fn();
const patch = vi.fn(async () => ({ favorite_topics: [] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/repo", () => ({ DEMO_MODE: true, repoReady: Promise.resolve(), getRepo: () => ({ profile: { patch } }) }));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => ({ favorite_topics: [], default_stake_usd: 25 }) }));
vi.mock("@/components/settings/TopicsPicker", () => ({ TopicsPicker: () => null }));

const { Onboarding } = await import("./Onboarding");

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
