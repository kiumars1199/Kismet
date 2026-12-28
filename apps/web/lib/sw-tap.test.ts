// A tap on a phone alert (public/sw.js): it opens the alert's bet, whatever Kismet pages are already open.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

const CODE = readFileSync("public/sw.js", "utf8");
type Win = { controlled: boolean; focus?: () => Promise<void>; navigate?: (u: string) => Promise<void> };

async function tap(url: unknown, wins: Win[]) {
  const on: Record<string, (e: unknown) => void> = {};
  const openWindow = vi.fn(async () => {});
  const matchAll = async (o: { includeUncontrolled?: boolean }) => wins.filter((w) => w.controlled || o.includeUncontrolled);
  runInNewContext(CODE, { URL, self: { location: { origin: "https://kismetodds.com" }, addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f; }, clients: { matchAll, openWindow } } });
  let done: Promise<unknown> = Promise.resolve();
  const close = vi.fn();
  on.notificationclick!({ notification: { close, data: { url } }, waitUntil: (p: Promise<unknown>) => { done = p; } });
  await done;
  expect(close).toHaveBeenCalled();
  return openWindow;
}
const win = (controlled: boolean) => ({ controlled, focus: vi.fn(async () => {}), navigate: vi.fn(async () => { if (!controlled) throw new TypeError("not controlled"); }) });

it("an open Kismet page comes to the front and goes to the bet", async () => {
  const w = win(true);
  expect(await tap("/m/1?side=0", [w])).not.toHaveBeenCalled();
  expect(w.focus).toHaveBeenCalled();
  expect(w.navigate).toHaveBeenCalledWith("/m/1?side=0");
});

it("a page that can't be sent there is left alone, and the bet opens in its own window", async () => {
  const w = win(false);
  expect(await tap("/m/1?side=0", [w])).toHaveBeenCalledWith("/m/1?side=0");
  expect(w.focus).not.toHaveBeenCalled();
  expect(await tap("/m/1", [{ controlled: true, focus: async () => {} }])).toHaveBeenCalledWith("/m/1");   // a browser without navigate()
});

it("the page that can be sent there is picked, also when it isn't the first", async () => {
  const w = win(true);
  expect(await tap("/m/1", [win(false), w])).not.toHaveBeenCalled();
  expect(w.navigate).toHaveBeenCalledWith("/m/1");
});

it("nothing open, or an address on another site", async () => {
  expect(await tap("/m/1", [])).toHaveBeenCalledWith("/m/1");
  expect(await tap("//evil.example/x", [])).toHaveBeenCalledWith("/");
});
