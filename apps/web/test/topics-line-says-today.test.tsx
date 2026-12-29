// @vitest-environment jsdom
// Dec 28: picking topics said "They show first in your quick filters." Those sit behind "Saved views and export" on All bets on a phone;
// what the choice does is open Today on these topics (lib/filters/default-topics.ts), which is what Settings says above it.
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ fetchMeta: () => new Promise(() => {}) }));
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => ({ favorite_topics: ["sports.nfl", "sports.nba"] }) }));
const { TopicsPicker } = await import("@/components/settings/TopicsPicker");
afterEach(cleanup);

it("says what choosing topics does", () => {
  const { container } = render(<TopicsPicker />);
  const line = container.querySelector('[aria-live="polite"] > span:not([aria-hidden])');
  expect(line?.textContent).toBe("2 chosen. Today opens on these.");
});
