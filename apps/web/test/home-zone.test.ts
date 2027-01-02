// Dec 25: the account's time zone started as New York for everyone and nothing set it from the phone, so alert times were hours off elsewhere.
import { expect, it } from "vitest";
import { zoneToSave } from "@/lib/repo/homeZone";

it("the starting zone gives way to the phone's own", () => {
  expect(zoneToSave("America/New_York", "Asia/Beirut", false)).toBe("Asia/Beirut");
});
it("a zone that was set, by hand or before, is never touched", () => {
  expect(zoneToSave("Europe/Paris", "Asia/Beirut", false)).toBeNull();        // travelling
  expect(zoneToSave("America/New_York", "Asia/Beirut", true)).toBeNull();     // New York picked in Settings
});
it("nothing to save: already there, unknown, or a browser that hides it behind UTC", () => {
  for (const phone of ["America/New_York", "UTC", "not/a zone", undefined]) expect(zoneToSave("America/New_York", phone, false), String(phone)).toBeNull();
});
