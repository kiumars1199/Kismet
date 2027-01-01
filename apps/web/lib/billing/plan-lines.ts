// What the Account page says about the plan: the status word, the date line, and whether "Manage billing" is offered.
// One rule, with no imports, so it can be tested on its own (test/plan-lines.test.ts). The page had these inline, and several states
// read wrong (Jan 1):
//  - a plan that ended long ago: "Free plan · Canceled · Access ends March 3" for good, a date in the past;
//  - unpaid, waiting for payment, paused: "Renews <date>", for a subscription that is not renewing;
//  - a plan given by Kismet to an account with an old cancelled subscription: "Pro plan · Canceled · Access ends <past date>", with
//    "Manage billing" and its "Cancelling keeps your plan…" note, and the gift's own line and end date never shown.
type Plan = { tier: string; status: string | null; current_period_end: string | null; cancel_at_period_end: boolean; gift_ends?: string | null };

const STATUS: Record<string, string> = {
  trialing: "Free trial", active: "Active", past_due: "Payment failed: update your card", canceled: "Canceled",
  unpaid: "Unpaid", incomplete: "Waiting for payment", paused: "Paused",
};
/** Stripe is still running this subscription: it will renew, or it is being retried. */
const RUNNING = new Set(["trialing", "active", "past_due"]);

export type PlanLines = {
  /** after "Pro plan · ", or null for nothing */
  status: string | null;
  /** which sentence the date belongs to, or null for no date line */
  date: "renews" | "trial" | "ends" | null;
  /** the plan is the subscription's own (not a gift over an old one): billing can be managed */
  billed: boolean;
};

export function planLines(me: Plan, now = Date.now()): PlanLines {
  const running = !!me.status && RUNNING.has(me.status);
  // a gift over a subscription that is no longer running: the plan on screen is the gift, and the old subscription's words are not about it
  if (me.gift_ends && !running) return { status: null, date: null, billed: false };
  if (!me.status) return { status: null, date: null, billed: false };
  const status = STATUS[me.status] ?? null;   // a Stripe word we have no words for is not shown raw ("incomplete_expired")
  const end = me.current_period_end ? Date.parse(me.current_period_end) : NaN;
  if (!Number.isFinite(end)) return { status, date: null, billed: true };
  if (running) return { status, date: me.cancel_at_period_end ? "ends" : me.status === "trialing" ? "trial" : "renews", billed: true };
  // not running: a date only while it still gives access, and never one that has passed
  return { status, date: me.tier !== "free" && end > now ? "ends" : null, billed: true };
}
