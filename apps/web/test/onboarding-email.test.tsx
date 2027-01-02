// @vitest-environment jsdom
// Dec 25: the morning email ticked in setup was sent once, as the page was leaving: a request dropped then left the email off and nobody knew.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AGAIN_MS } from "@/lib/ask";

const replace = vi.fn();
const patch = vi.fn(async () => ({ favorite_topics: [] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/repo", () => ({ DEMO_MODE: false, repoReady: Promise.resolve(), isRepoReady: () => true, getRepo: () => ({ profile: { patch }, profileSnapshot: () => ({ onboarded_at: null, default_stake_usd: 25 }) }) }));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => ({ favorite_topics: [], default_stake_usd: 25 }), useRepoReady: () => true }));
vi.mock("@/components/settings/TopicsPicker", () => ({ TopicsPicker: () => null }));
const { Onboarding } = await import("@/components/onboarding/Onboarding");

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); replace.mockClear(); });
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tickAndSkip = async () => {
  render(<Onboarding next="/account" />);
  fireEvent.click(screen.getByRole("checkbox"));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Skip setup" })); });
};

it("the page waits for the email choice, and the request outlives the page", async () => {
  let answer = (_: Response) => {};
  const f = vi.fn((_u: string, _i?: RequestInit) => new Promise<Response>((r) => { answer = r; }));
  vi.stubGlobal("fetch", f);
  await tickAndSkip();
  await pass(500);
  expect(f.mock.calls[0]![0]).toBe("/api/digest/optin");
  expect(f.mock.calls[0]![1]).toMatchObject({ method: "POST", keepalive: true, body: '{"on":true}' });
  expect(replace).not.toHaveBeenCalled();
  answer(Response.json({ on: true }));
  await pass(10);
  expect(replace).toHaveBeenCalledWith("/account");
});
it("no answer: setup still ends after 2 s, and it is asked once more", async () => {
  const f = vi.fn(() => new Promise<Response>(() => {}));
  vi.stubGlobal("fetch", f);
  await tickAndSkip();
  await pass(2_100);
  expect(replace).toHaveBeenCalledWith("/account");
  await pass(AGAIN_MS);
  expect(f).toHaveBeenCalledTimes(2);
});
