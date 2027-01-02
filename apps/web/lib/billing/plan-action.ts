// What a plan button does for someone already on a paid plan. Plain rules with no imports of their own, so the server (lib/billing/planCtx.ts)
// and the browser (components/pricing/Plans.tsx) share one copy.
import type { Tier } from "@/lib/entitlements";

/** Stripe is done with a subscription in one of these states: nothing left to change in the billing portal. */
const OVER = new Set(["canceled", "incomplete_expired"]);
/** A paid plan nobody is billed for: no Stripe subscription on the account, or only one that is over. Free, signed out and demo are
 *  never this. "Over" counts since Jan 1: someone who cancelled long ago and was later given Pro by Kismet has the status "canceled",
 *  which read as "billed", so "Switch to Premium" opened a billing portal with no subscription in it and nothing to switch: a dead
 *  end on a button that takes payment. Checkout itself already sells to that account (alreadyPaying in lib/billing/stripe.ts).
 *  A subscription Stripe still holds (unpaid, paused, waiting for payment) stays "billed": it is fixed or ended in the portal. */
export const noSubscription = (me: { user: unknown; tier: Tier; status?: string | null; demo?: boolean }): boolean =>
  !!me.user && !me.demo && me.tier !== "free" && (!me.status || OVER.has(me.status));
/** What the button of a paid card does for someone signed in on a paid plan (`tier`), looking at another paid plan (`id`).
 *  Billed through Stripe: the portal changes the plan. Not billed: a plan above theirs is bought like any other, and a plan below it is
 *  already theirs. */
export function otherPlanAction(id: string, tier: Tier, noSub: boolean): "portal" | "checkout" | "included" {
  if (!noSub) return "portal";
  return tier === "premium" && id === "pro" ? "included" : "checkout";
}
