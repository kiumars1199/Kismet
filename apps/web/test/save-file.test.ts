// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { fromCsv, toCsv } from "@/lib/journal";
import type { JournalEntry } from "@/lib/repo/types";
import { fileDay, saveFile } from "@/lib/saveFile";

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

test("My bets' file, with Excel's mark in front, reads back in", () => {
  const bet = { market_id: "kalshi:KXLALIGAGAME-1", side_index: 0, outcome: "Atlético", question: "Atlético wins", category: "sports", niche: "soccer", price: 0.965, shares: 10, fee: 0.0024,
    placed_at: "2026-12-27T19:00:00.000Z", result: null } as unknown as JournalEntry;
  const { rows, skipped } = fromCsv("\uFEFF" + toCsv([bet]));
  expect(skipped).toBe(0);
  expect(rows[0]).toMatchObject({ market_id: bet.market_id, question: "Atlético wins", price: 0.965, fee: 0.0024 });
});

// Dec 30: files were dated by London's day, so one saved in the evening in New York carried tomorrow's date.
test.each([["America/New_York", "2026-12-30"], ["Asia/Beirut", "2026-12-31"], ["UTC", "2026-12-31"]])("a file's date is the phone's own day: %s", (tz, day) => {
  vi.stubEnv("TZ", tz);
  expect(fileDay(new Date("2026-12-31T01:30:00Z"))).toBe(day);
  vi.unstubAllEnvs();
});
