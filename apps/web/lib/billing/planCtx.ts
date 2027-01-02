// Server-known state for the plan buttons (T-291 #12): billing and accounts come from env, the user and plan from the
// session, so the first HTML already has the right button and never flashes a disabled "Coming soon".
import "server-only";
import { authEnabled, getMe, type Me } from "@/lib/auth/server";
import { billingMode } from "@/lib/billing/stripe";
import { DEMO_MODE } from "@/lib/config";
import type { PlanCtx } from "@/components/pricing/Plans";
import { noSubscription } from "@/lib/billing/plan-action";

/** `me`: pass it when the page already has it (one auth lookup per request). */
export async function planCtx(me?: Pick<Me, "user" | "tier"> & Partial<Pick<Me, "trialed" | "status" | "billing_interval">>): Promise<PlanCtx> {
  const m = me ?? (await getMe());
  return { demo: DEMO_MODE, auth: authEnabled(), billing: billingMode() !== null, signedIn: !!m.user, tier: m.tier, trialed: !!m.trialed, interval: m.billing_interval ?? null,
    // only when the caller's `me` says so: one passed without its status is never taken for a gifted plan
    noSub: "status" in m && noSubscription({ user: m.user, tier: m.tier, status: m.status, demo: DEMO_MODE }) };
}
