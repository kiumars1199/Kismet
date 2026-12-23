import { describe, expect, it, vi } from "vitest";
import { dateText, numberText } from "./intl";
import { validZone } from "./zone";

const ZONES = [undefined, "UTC", "America/New_York", "Asia/Beirut", "Asia/Kolkata", "Pacific/Auckland"];
const DATES = [0, 1_794_873_437_000, 1_797_985_269_123, Date.UTC(2026, 2, 8, 7, 30), Date.UTC(2026, 10, 1, 5, 59), Date.UTC(2027, 0, 1)];
const TIMES: Intl.DateTimeFormatOptions[] = [
  { weekday: "short", hour: "numeric", minute: "2-digit" },
  { weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" },
  { dateStyle: "medium", timeStyle: "short" },
  { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" },
];
const DAYS: Intl.DateTimeFormatOptions[] = [{ month: "short", day: "numeric" }, { weekday: "short" }, { month: "short", day: "numeric", year: "numeric" }];

describe("the kept formatters", () => {
  it("give the same text as toLocaleString, letter for letter", () => {
    for (const timeZone of ZONES) for (const t of DATES) {
      const d = new Date(t);
      for (const o of TIMES) expect(dateText(d, { ...o, timeZone })).toBe(d.toLocaleString("en-US", { ...o, timeZone }));
      for (const o of DAYS) expect(dateText(d, { ...o, timeZone })).toBe(d.toLocaleDateString("en-US", { ...o, timeZone }));
      expect(dateText(d, { timeZone }, "en-CA")).toBe(d.toLocaleDateString("en-CA", { timeZone }));   // KalshiDay's day key
    }
    for (const n of [0, 3, -0.5, 999, 1000, 12_345.678, 1e9, -4200]) {
      expect(numberText(n)).toBe(n.toLocaleString("en-US"));
      const two = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
      expect(numberText(n, two)).toBe(n.toLocaleString("en-US", two));
    }
    expect(dateText(new Date(NaN), { month: "short" })).toBe(new Date(NaN).toLocaleString("en-US", { month: "short" }));
  });
  it("throw on a bad zone like toLocaleString, and are built once", () => {
    expect(() => dateText(new Date(0), { month: "short", timeZone: "No/Where" })).toThrow(RangeError);
    const made = vi.spyOn(Intl, "DateTimeFormat");
    for (let i = 0; i < 50; i++) { dateText(new Date(i * 1e9), { month: "long", timeZone: "Asia/Tokyo" }); validZone("Asia/Tokyo"); validZone("No/Where"); }
    expect(made.mock.calls.filter(([, o]) => o?.timeZone === "Asia/Tokyo").length).toBeLessThanOrEqual(2);
    made.mockRestore();
  });
});
