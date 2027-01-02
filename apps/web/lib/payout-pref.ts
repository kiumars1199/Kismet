// The payout the user likes (UI v2 onboarding, "What payouts do you like?"): Safer ~1.3x, ~2x, Big 3x+. Saved per user on their profile
// (profiles.payout_pref, own-row RLS; local profile in demo) and meant for one thing: which payout range tab Best bets opens on.
// Home reads it with defaultPayoutRange() on the server side of a request that has the profile, or useDefaultPayoutRange() in the browser.
// It is the user's own filter choice, never a ranking of bets from their positions.
import { useProfile } from "@/lib/repo/hooks";
import type { Profile } from "@/lib/repo/types";

export type PayoutPref = NonNullable<Profile["payout_pref"]>;
/** The three range tabs of Best bets (docs/design/ui-v2/README.md): 1.1–1.5x · 1.5–3x · 3x+. `max` undefined = no upper limit. */
export interface PayoutRange { id: "1.1-1.5" | "1.5-3" | "3+"; min: number; max?: number }

export const RANGES: Record<PayoutRange["id"], PayoutRange> = {
  "1.1-1.5": { id: "1.1-1.5", min: 1.1, max: 1.5 },
  "1.5-3": { id: "1.5-3", min: 1.5, max: 3 },
  "3+": { id: "3+", min: 3 },
};

export const PAYOUT_PREFS: readonly { id: PayoutPref; label: string; range: PayoutRange["id"] }[] = [
  { id: "safer", label: "Safer ~1.3x", range: "1.1-1.5" },
  { id: "mid", label: "Middle ~2x", range: "1.5-3" },   // named like the two beside it (Dec 28): "~2x" alone was the one chip with no word on it
  { id: "big", label: "Big 3x+", range: "3+" },
];

/** The range tab Best bets opens on for this preference. No preference saved: the first range (the safest), what Home shows today. */
export function defaultPayoutRange(pref: PayoutPref | null | undefined): PayoutRange {
  const o = PAYOUT_PREFS.find((p) => p.id === pref);
  return RANGES[o ? o.range : "1.1-1.5"];
}

/** Browser: the saved preference's range (updates when the profile does). */
export function useDefaultPayoutRange(): PayoutRange {
  return defaultPayoutRange(useProfile().payout_pref);
}
