// F9: the one sentence shown above a bet button. Pure and client-safe (no config import).
export type VenueKey = "kalshi" | "polymarket_us" | "polymarket_intl";
export type AvailStatus = "available" | "restricted" | "unverified";

/** Name of the venue as users read it. */
export const VENUE_NAMES: Record<VenueKey, string> = { kalshi: "Kalshi", polymarket_us: "Polymarket US", polymarket_intl: "Polymarket" };

/** "Kalshi: available in Texas" / "not available in Texas" / "check Kalshi for Texas" (not sourced) / "Check your state" (no state). */
export function availabilityLine(venue: VenueKey, stateName: string | null, status: AvailStatus | null): string {
  const name = VENUE_NAMES[venue];
  if (!stateName || !status) return "Check your state";
  if (status === "available") return `${name}: available in ${stateName}`;
  if (status === "restricted") return `${name}: not available in ${stateName}`;
  return `Check ${name} for ${stateName}`;
}

/** What the state picker promises (Jan 2). It said "Bets then show whether you can place them there (on Kalshi bets, under 'Why this
 *  bet?')", and a Kalshi bet then said "Check Kalshi for Texas" for every state: we have no verified state-by-state list for Kalshi, so no state
 *  is marked either way. The promise now says which bets get an answer. A test holds it to config/venue-availability.json: the day a
 *  Kalshi state is verified, it fails and this sentence is rewritten. */
export const STATE_PROMISE = "Polymarket bets then show whether you can place them there. We don't have a state list for Kalshi, so its bets say to check with Kalshi.";
