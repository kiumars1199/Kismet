// @vitest-environment jsdom
// Dec 29: the first tap on "Add a bet" and "Saved views" waited 0.3 s for their code; it is there before the tap now.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { warmed } from "@/lib/warmed";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const Lazy = ({ name }: { name: string }) => <p>lazy {name}</p>, Real = ({ name }: { name: string }) => <p>real {name}</p>;
const setup = (load = vi.fn(async () => Real)) => {
  const [Piece, useWarm] = warmed(Lazy, load);
  const Page = ({ open }: { open: boolean }) => { useWarm(1_000); return open ? <Piece name="window" /> : <i>closed</i>; };
  return { load, Page };
};
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

it("is fetched after the page has settled, once, and drawn directly", async () => {
  const { load, Page } = setup();
  const page = render(<Page open={false} />);
  await pass(900);
  expect(load).not.toHaveBeenCalled();
  await pass(200);
  page.rerender(<Page open />);
  expect(screen.queryByText("real window")).not.toBeNull();
  cleanup();
  render(<Page open={false} />);
  await pass(2_000);
  expect(load).toHaveBeenCalledTimes(1);
});

it("opened sooner, it keeps the copy it opened with (what was typed in it stays); the next one is direct", async () => {
  const { Page } = setup();
  const page = render(<Page open />);
  await pass(2_000);
  expect(screen.queryByText("lazy window")).not.toBeNull();
  page.rerender(<Page open={false} />);
  page.rerender(<Page open />);
  expect(screen.queryByText("real window")).not.toBeNull();
});

it("a failed fetch, or a page left first: the tap loads it as before", async () => {
  const { load, Page } = setup(vi.fn(async () => { throw new Error("offline"); }));
  render(<Page open={false} />).unmount();
  await pass(2_000);
  expect(load).not.toHaveBeenCalled();
  const page = render(<Page open={false} />);
  await pass(2_000);
  page.rerender(<Page open />);
  expect(screen.queryByText("lazy window")).not.toBeNull();
});
