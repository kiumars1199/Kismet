// @vitest-environment jsdom
// Dec 29: a saved view dropped on the last one went in before it, so nothing could be moved to the end.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ views: [] as { id: string; name: string; emoji: null; query: object; is_default: boolean; position: number }[], update: vi.fn(async () => null) }));
vi.mock("@/lib/repo/hooks", () => ({ useCollection: () => s.views }));
vi.mock("@/lib/repo", () => ({ getRepo: () => ({ presets: { update: s.update, list: async () => s.views } }) }));
import { PresetBar } from "@/components/presets/PresetBar";
import { defaultState } from "@/lib/filters/state";

afterEach(() => { cleanup(); s.update.mockClear(); });

const dropOn = async (from: string, to: string) => {
  s.views = ["A", "B", "C"].map((name, position) => ({ id: name, name, emoji: null, query: { q: name }, is_default: false, position }));
  render(<PresetBar state={defaultState()} onChange={() => {}} />);
  const chip = (n: string) => screen.getByRole("button", { name: n }).parentElement!;
  fireEvent.dragStart(chip(from));
  fireEvent.drop(chip(to));
  await waitFor(() => expect(s.update).toHaveBeenCalledTimes(3));
  return (s.update.mock.calls as unknown as [string, { position: number }][]).sort((a, b) => a[1].position - b[1].position).map((c) => c[0]).join("");
};

it.each([["A", "C", "BCA"], ["A", "B", "BAC"], ["C", "A", "CAB"], ["B", "A", "BAC"]])("%s dropped on %s: %s", async (from, to, order) => {
  expect(await dropOn(from, to)).toBe(order);
});
