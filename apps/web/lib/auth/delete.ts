// Account deletion, shared by "Delete account" (/api/account) and the admin panel (/api/admin).
// Stripe first: a failed cancel must not leave a paying ghost. Then the Supabase user (every row cascades).
import "server-only";
import { supabaseAdmin } from "@/lib/auth/server";
import { liveSubscriptionIds, stripeClient } from "@/lib/billing/stripe";

export type DeleteResult = { ok: true } | { ok: false; status: number; error: string };

export async function deleteAccount(userId: string, self = true): Promise<DeleteResult> {
  const db = supabaseAdmin();
  const { data: sub, error: unread } = await db.from("subscriptions").select("stripe_subscription_id, stripe_customer_id, status").eq("user_id", userId).maybeSingle();
  // The plan could not be read (the database had a bad moment). Going on meant "no plan": the account was deleted and its subscription
  // never canceled, so a card kept being charged for an account that no longer exists (Dec 26). No answer is not "no plan".
  if (unread) {
    console.error("[account] plan not read before delete", unread.message);
    return { ok: false, status: 502, error: `Couldn't check ${self ? "your" : "the"} plan. Nothing was deleted. Try again.` };
  }
  const stripe = stripeClient();
  const onFile = sub?.stripe_subscription_id && sub.status !== "canceled" ? [sub.stripe_subscription_id] : [];
  // …and the row is not all there can be (Jan 1): it names one subscription, and only once Stripe's webhook has landed. Deleted right
  // after paying, or holding two subscriptions, the account went and a subscription stayed, billing a card nobody could sign in to
  // stop. Stripe is asked what this account has, and all of it is canceled. Stripe not answering is not "nothing to cancel" either.
  let live: string[] = [];
  if (stripe) {
    try { live = await liveSubscriptionIds(stripe, { userId, customer: sub?.stripe_customer_id }); } catch (e) {
      // A customer Stripe no longer has (removed there by hand) has no subscriptions: that is an answer, and the account can go.
      // Anything else is no answer.
      if ((e as { code?: string }).code === "resource_missing") live = []; else {
        console.error("[account] subscriptions not listed before delete", e instanceof Error ? e.message : e);
        return { ok: false, status: 502, error: `Couldn't check ${self ? "your" : "the"} plan with Stripe. Nothing was deleted. Try again.` };
      }
    }
  }
  const toCancel = [...new Set([...onFile, ...live])];
  if (toCancel.length && !stripe) {
    return { ok: false, status: 409, error: self ? "Cancel your plan from Manage billing first, then delete the account." : "Stripe isn't configured, so the subscription can't be canceled. Nothing was deleted." };
  }
  let canceled = 0;
  for (const id of toCancel) {
    try {
      await stripe!.subscriptions.cancel(id);
      canceled++;
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== "resource_missing") {
        console.error("[account] stripe cancel failed", e instanceof Error ? e.message : e);
        // one of two may be canceled already: say so, so "Nothing was deleted" is not read as "nothing changed"
        return { ok: false, status: 502, error: canceled
          ? `Couldn't cancel all of ${self ? "your" : "the"} subscriptions. The account was not deleted. Try again.`
          : `Couldn't cancel ${self ? "your" : "the"} subscription. Nothing was deleted. Try again.` };
      }
    }
  }
  const { error } = await db.auth.admin.deleteUser(userId);
  if (error) {
    console.error("[account] delete failed", error.message);
    // The plan is gone by now and the account is not (Jan 1): "Couldn't delete the account" alone hid that the paid time had ended.
    return { ok: false, status: 502, error: canceled ? `${self ? "Your" : "The"} subscription was canceled, but the account wasn't deleted. Try again.` : "Couldn't delete the account. Try again." };
  }
  return { ok: true };
}
