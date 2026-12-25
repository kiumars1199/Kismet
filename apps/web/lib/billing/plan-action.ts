// What a plan button does for someone already on a paid plan. Plain rules with no imports of their own, so the server (lib/billing/planCtx.ts)
// and the browser (components/pricing/Plans.tsx) share one copy.
import type { Tier } from "@/lib/entitlements";

/** A paid plan nobody is billed for: no Stripe status on the account. Free, signed out and demo are never this. */
export const noSubscription = (me: { user: unknown; tier: Tier; status?: string | null; demo?: boolean }): boolean =>
  !!me.user && !me.demo && me.tier !== "free" && !me.status;
/** What the button of a paid card does for someone signed in on a paid plan (`tier`), looking at another paid plan (`id`).
 *  Billed through Stripe: the portal changes the plan. Not billed: a plan above theirs is bought like any other, and a plan below it is
 *  already theirs. */
export function otherPlanAction(id: string, tier: Tier, noSub: boolean): "portal" | "checkout" | "included" {
  if (!noSub) return "portal";
  return tier === "premium" && id === "pro" ? "included" : "checkout";
}
