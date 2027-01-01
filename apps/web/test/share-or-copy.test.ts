// @vitest-environment jsdom
// Jan 1 2027: where the share window is refused (some apps' own browsers), "Share" on a bet did nothing and said nothing.
import { afterEach, describe, expect, it, vi } from "vitest";
import { shareOrCopy } from "@/lib/copyText";

const data = { title: "Georgia to beat BYU", url: "https://kismetodds.com/m/x" };
const set = (over: { share?: unknown; write?: unknown }) => {
  Object.defineProperty(navigator, "share", { value: over.share, configurable: true });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: over.write ?? vi.fn(async () => {}) }, configurable: true });
  return navigator as unknown as { clipboard: { writeText: ReturnType<typeof vi.fn> } };
};
const fails = (name: string) => vi.fn(async () => { throw new DOMException("no", name); });
afterEach(() => set({}));

describe("shareOrCopy", () => {
  it("sends through the phone's share window and copies nothing", async () => {
    const share = vi.fn(async () => {}), n = set({ share });
    expect(await shareOrCopy(data, true)).toBe("shared");
    expect(share).toHaveBeenCalledWith(data);
    expect(n.clipboard.writeText).not.toHaveBeenCalled();
  });
  it("closed without sending, or tapped twice: says and copies nothing", async () => {
    for (const name of ["AbortError", "InvalidStateError"]) {
      const n = set({ share: fails(name) });
      expect(await shareOrCopy(data, true)).toBe("shut");
      expect(n.clipboard.writeText).not.toHaveBeenCalled();
    }
  });
  it("refused: the link is copied instead", async () => {
    const n = set({ share: fails("NotAllowedError") });
    expect(await shareOrCopy(data, true)).toBe("copied");
    expect(n.clipboard.writeText).toHaveBeenCalledWith(data.url);
  });
  it("a computer, or no share window: copied", async () => {
    const share = vi.fn();
    set({ share });
    expect(await shareOrCopy(data, false)).toBe("copied");
    expect(share).not.toHaveBeenCalled();
    set({});
    expect(await shareOrCopy(data, true)).toBe("copied");
  });
  it("the clipboard refused too: the older way, and if that fails it says so", async () => {
    set({ write: fails("NotAllowedError") });
    const old = vi.fn(() => true);
    Object.defineProperty(document, "execCommand", { value: old, configurable: true });
    expect(await shareOrCopy(data, true)).toBe("copied");
    old.mockReturnValue(false);
    expect(await shareOrCopy(data, true)).toBe("refused");
  });
});
