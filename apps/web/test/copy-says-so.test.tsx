// @vitest-environment jsdom
// Dec 29: where a browser refuses the clipboard (some apps' own browsers), "Copy link" did nothing and said nothing.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InviteScreen } from "@/components/share/InviteScreen";
import { ShareSheet } from "@/components/share/ShareSheet";
import { COPY_REFUSED } from "@/lib/copyText";

const invite = { code: "abc", url: "https://kismetodds.com/invite/abc", verified: 0, target: 5, rewarded: false, comp_until: null };
let oldWay = false, picture = true;
beforeEach(() => {
  picture = true;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => u.startsWith("/api/invite") ? Response.json(invite) : picture ? Response.json({ path: "/m/1?s=x", image: "/api/og/bet/1" }) : Response.json({}, { status: 500 })));
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw new Error("refused"); } } });
  document.execCommand = vi.fn(() => oldWay);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("invite: the older way of copying is tried, and works", async () => {
  oldWay = true;
  render(<InviteScreen />);
  fireEvent.click(await screen.findByRole("button", { name: "Copy" }));
  expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
  expect(screen.queryByText(COPY_REFUSED)).toBeNull();
  expect(document.querySelector("textarea")).toBeNull();
});

it("invite: refused both ways, it says what to do", async () => {
  oldWay = false;
  render(<InviteScreen />);
  fireEvent.click(await screen.findByRole("button", { name: "Copy" }));
  expect(await screen.findByText(COPY_REFUSED)).toBeTruthy();
});

it("sharing a bet: refused, the link is there to copy by hand", async () => {
  oldWay = false;
  render(<ShareSheet marketId="1" />);
  fireEvent.click(screen.getByTestId("share-bet"));
  await screen.findByText("Save image");
  fireEvent.click(screen.getAllByText("Copy link")[0]!);
  await waitFor(() => expect((screen.getByLabelText("Link to this bet") as HTMLInputElement).value).toMatch(/\/m\/1\?s=x$/));
});

it("sharing a bet: no Save image when there is no image", async () => {
  picture = false;
  render(<ShareSheet marketId="1" />);
  fireEvent.click(screen.getByTestId("share-bet"));
  await screen.findByText(/The image isn't available/);
  expect(screen.queryByText("Save image")).toBeNull();
});

it("sharing a bet: Share and Copy wait for the link with the invite code, and still work when it can't be made", async () => {
  const shared: string[] = [];
  Object.defineProperty(navigator, "share", { configurable: true, value: async (d: ShareData) => { shared.push(d.url!); } });
  try {
    for (const [ok, url] of [[true, /\/m\/1\?s=x$/], [false, /\/m\/1$/]] as const) {
      picture = ok;
      render(<ShareSheet marketId="1" />);
      fireEvent.click(screen.getByTestId("share-bet"));
      const button = screen.getByRole("button", { name: "Share", hidden: true }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect((screen.getAllByText("Copy link")[0] as HTMLButtonElement).disabled).toBe(true);
      await waitFor(() => expect(button.disabled).toBe(false));
      fireEvent.click(button);
      expect(shared.at(-1)).toMatch(url);
      cleanup();
    }
  } finally { Reflect.deleteProperty(navigator, "share"); }
});

it("sharing a bet: the phone's share window refused, the link is copied and it says so; closed, nothing happens (Jan 1)", async () => {
  oldWay = true;
  let why = "NotAllowedError";
  Object.defineProperty(navigator, "share", { configurable: true, value: async () => { throw new DOMException("no", why); } });
  try {
    for (why of ["NotAllowedError", "AbortError"]) {
      render(<ShareSheet marketId="1" />);
      fireEvent.click(screen.getByTestId("share-bet"));
      const button = screen.getByRole("button", { name: "Share", hidden: true }) as HTMLButtonElement;
      await waitFor(() => expect(button.disabled).toBe(false));
      fireEvent.click(button);
      if (why === "NotAllowedError") await screen.findByText("Link copied");
      else { await new Promise((r) => setTimeout(r, 20)); expect(screen.queryByText("Link copied")).toBeNull(); }
      cleanup();
    }
  } finally { Reflect.deleteProperty(navigator, "share"); }
});
