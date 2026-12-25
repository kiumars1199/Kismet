// The account's time zone (alert texts, quiet hours, the morning email, My bets dates) starts as New York in the database, and nothing ever set
// it from the phone (Dec 25): someone in Beirut read every time seven hours off. While it is still that starting value, the phone's own zone
// replaces it, unless New York was picked by hand in Settings.
import { validZone } from "@/lib/zone";
import { DEFAULT_PROFILE } from "./types";

const CHOSEN = "kismet:zone-chosen";

/** The zone to save, or null to leave it. */
export function zoneToSave(saved: string, phone: string | undefined, chosen: boolean): string | null {
  const z = validZone(phone);
  return !chosen && z && z !== "UTC" && saved === DEFAULT_PROFILE.timezone && z !== saved ? z : null;
}

export const zoneChosen = (): boolean => { try { return localStorage.getItem(CHOSEN) === "1"; } catch { return false; } };
// ponytail: kept in this browser only, so a hand-picked New York is replaced on another device outside it; a profile column if anyone minds.
export const markZoneChosen = (): void => { try { localStorage.setItem(CHOSEN, "1"); } catch { /* private browsing: nothing to remember it in */ } };
