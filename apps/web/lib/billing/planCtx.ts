// Server-known state for the plan buttons (T-291 #12): billing and accounts come from env, the user and plan from the
// session, so the first HTML already has the right button and never flashes a disabled "Coming soon".
import "server-only";
import { authEnabled, getMe, type Me } from "@/lib/auth/server";
import { billingMode } from "@/lib/billing/stripe";
import { DEMO_MODE } from "@/lib/config";
import type { PlanCtx } from "@/components/pricing/Plans";
import { noSubscription } from "@/lib/billing/plan-action";

/** `me`: pass it when the page already has it (one auth lookup per request). */
export async function planCtx(me?: Pick<Me, "user" | "tier"> & Partial<Pick<Me, "trialed" | "status" | "billing_interval" | "gift_ends" | "cancel_at_period_end">>): Promise<PlanCtx> {
  const m = me ?? (await getMe());
  // only when the caller's `me` says so: one passed without its status is never taken for a gifted plan
  const noSub = "status" in m && noSubscription({ user: m.user, tier: m.tier, status: m.status, demo: DEMO_MODE });
  // How the plan is billed, by the Account page's own rule (app/account/page.tsx): only a plan that is being billed. The row keeps its
  // period after a subscription ends, so a gifted or ending plan would read "billed monthly" with nobody billing it (review, Jan 2).
  const billed = !noSub && m.tier !== "free" && !m.gift_ends && !m.cancel_at_period_end && (m.status === "active" || m.status === "trialing" || m.status === "past_due");
  return { demo: DEMO_MODE, auth: authEnabled(), billing: billingMode() !== null, signedIn: !!m.user, tier: m.tier, trialed: !!m.trialed,
    interval: billed ? m.billing_interval ?? null : null, noSub };
}
