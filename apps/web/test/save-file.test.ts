// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { saveFile } from "@/lib/saveFile";

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

// Dec 27: the file was dropped in the same moment as the tap; an iPhone asks first.
test("the file is still there while the phone asks whether to download it", () => {
  vi.useFakeTimers();
  URL.createObjectURL = vi.fn(() => "blob:file");
  URL.revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.isConnected).toBe(true);
    expect(this.download).toBe("my-bets.csv");
  });
  saveFile(new Blob(["a"]), "my-bets.csv");
  expect(click).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(30_000);
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  expect(document.querySelector("a[download]")).toBeNull();
  vi.advanceTimersByTime(31_000);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:file");
});
