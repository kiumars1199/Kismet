"use client";
import { forgetPaidReturn, paidReturn } from "@/lib/pricing/paid-return";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Dialog, Field, btn, btnDanger, btnPrimary, input } from "@/components/kit";
import { useProfile, useRepoReady, useStoreState } from "@/lib/repo/hooks";
import { loadMe, useMe } from "@/lib/me";
import { track } from "@/lib/telemetry";
import type { Tier } from "@/lib/entitlements";
import { fetchEnds } from "@/lib/fetchEnds";
import { wentToLogin } from "@/lib/signedOut";

/** true: the browser is on its way to another page. */
async function goTo(path: string, setError: (s: string) => void): Promise<boolean> {
  const res = await fetchEnds(path, { method: "POST" }).catch(() => null);
  if (wentToLogin(res)) return true;
  const body = await res?.json().catch(() => null);
  if (res?.ok && body?.url) { window.location.assign(body.url); return true; }
  setError(body?.error ?? "Something went wrong. Try again.");
  return false;
}

/** The line for a plan nobody is billed for. With an end date it says so (Dec 25: a one-month reward never said it ends). */
export const giftNote = (ends?: string | null): string => ends
  ? `Your plan was given to you by Kismet and runs until ${ends}. There's no subscription, so nothing to cancel or bill.`
  : "Your plan was given to you by Kismet: there's no subscription, so nothing to cancel or bill.";

/** Opens Stripe's billing page. Also on the pause screen: a break must not keep anyone from cancelling a plan that renews (Dec 25). */
export function ManageBilling({ onError }: { onError: (s: string) => void }) {
  const [busy, setBusy] = useState(false);
  // "Opening…" stays until Stripe's page is there (Jan 1): the button went back to its name the moment the browser was told to go, a
  // second or two before that page showed, which read as "nothing happened" and took a second tap. Back from Stripe can bring this page
  // back exactly as it was left, so it is put right then.
  // Also when this page comes back into view without having been left: added to an iPhone's home screen, Stripe opens in a sheet over
  // the app, and closing it fires no "pageshow". And after 10 s whatever happened (Stop pressed while Stripe loaded).
  useEffect(() => {
    if (!busy) return;
    const back = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    const seen = () => { if (document.visibilityState === "visible") setBusy(false); };
    const t = setTimeout(() => setBusy(false), 10_000);
    window.addEventListener("pageshow", back);
    document.addEventListener("visibilitychange", seen);
    return () => { clearTimeout(t); window.removeEventListener("pageshow", back); document.removeEventListener("visibilitychange", seen); };
  }, [busy]);
  return (
    <button type="button" className={btn} disabled={busy} data-testid="manage-billing"
      onClick={async () => { onError(""); setBusy(true); if (!(await goTo("/api/stripe/portal", onError))) setBusy(false); }}>
      {busy ? "Opening…" : "Manage billing or cancel"}
    </button>
  );
}

export function AccountActions({ kind, tier, billing, hasCustomer, giftEnds }: { kind: "billing" | "signout"; tier: Tier; billing: boolean; hasCustomer: boolean; giftEnds?: string | null }) {
  const [error, setError] = useState("");
  if (kind === "signout") {
    return (
      <div className="flex flex-wrap gap-2">
        <form method="post" action="/api/auth/signout"><button className={btn}>Sign out</button></form>
        <form method="post" action="/api/auth/signout">
          <input type="hidden" name="scope" value="global" />
          <button className={btn}>Sign out everywhere</button>
        </form>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2">
        {hasCustomer && <ManageBilling onError={setError} />}
        {tier !== "premium" && (billing
          ? <Link href="/pricing" className={btnPrimary}>{tier === "free" ? "Upgrade" : "Get Premium"}</Link>
          : <span className="text-sm text-muted">Paid plans: coming soon</span>)}
      </div>
      {/* #18: Terms and FAQ say "cancel from your account page"; say where, and when there is nothing to cancel */}
      <p data-testid="billing-note" className="max-w-xs text-xs text-muted sm:text-right">
        {hasCustomer
          ? "Change plan, update your card, see receipts or cancel. Cancelling keeps your plan until the end of the period you paid for."
          : tier === "free" ? "No subscription, so nothing to cancel or bill."
          : giftNote(giftEnds)}
      </p>
      {error && <p role="alert" className="text-sm text-warning">{error}</p>}
    </div>
  );
}

/** After Stripe Checkout: wait for the webhook to change the plan (never grants access itself, docs/15). */
/** What the line says once the plan shows. A free trial took no payment (Dec 24: it said "Payment confirmed" over a $0 checkout, which reads
 *  as a charge): say so, and when the first payment is. `ends`: the account page's own date for the period's end. */
export function checkoutDoneText(trialing: boolean, ends?: string | null): string {
  if (!trialing) return "Payment confirmed. Your plan is active.";
  return `Your free trial has started. No charge today.${ends ? ` Your first payment is on ${ends}, unless you cancel before then.` : ""}`;
}

/** The button beside the line once the plan is active: every bet is on Today now. */
export const CHECKOUT_NEXT = "See today's bets";
/** …or, when they came to Pricing from a page of ours in this tab, back to it (setup first, when it is not done). */
export const CHECKOUT_BACK = "Back to where you were";
/** The same button for someone who has not been through setup (Jan 1). Starting a trial from Pricing signs up and pays without it, so
 *  Today opened on every topic (a Fed decision first, for someone here for the NFL), and setup then turned up unasked at the next
 *  log-in. Setup comes now, and ends on Today. */
export const CHECKOUT_SETUP = "Pick your sports";
export const CHECKOUT_SETUP_HREF = "/onboarding?next=%2F";

/** A minute on, and the account still has no plan (Dec 28). This said "Checkout complete." to anyone at /account?checkout=success: a
 *  Free account that never paid got it from an old address in the browser's history. All we know is that no plan has shown up, so that
 *  is what it says, with what to do if they did just pay. The mark then leaves the address: a refresh does not start the wait again. */
export const CHECKOUT_UNSEEN = "No new plan is showing on this account yet. If you just paid, it can take a few minutes: refresh this page shortly.";

/** True the first time it is asked in this tab, false after (and true where the browser keeps nothing: the worst case is the old page). */
function onceOnly(key: string): boolean {
  try { if (sessionStorage.getItem(key)) return false; sessionStorage.setItem(key, "1"); return true; } catch { return false; }
}

export function CheckoutStatus({ ends }: { ends?: string | null }) {
  const me = useMe();
  const [gaveUp, setGaveUp] = useState(false);
  const paid = !!me && me.tier !== "free";
  const ready = useRepoReady();
  const { onboarded_at, favorite_topics } = useProfile();
  const setup = ready && !onboarded_at && !favorite_topics.length;   // as the nudge on Today decides it (OnboardingNudge)
  // The plan is known before the profile is: the button would read "See today's bets" for a moment and then change under a thumb.
  const store = useStoreState();
  const shown = paid && store !== "loading";
  useEffect(() => { if (paid) track("checkout_completed"); }, [paid]);
  // The page they opened Pricing from, in this tab (lib/pricing/paid-return.ts): the bet they were checking when the limit came up.
  // Read before the button is shown (its space is held until the plan is confirmed), so it never changes under a thumb.
  const [back, setBack] = useState<string | null>(null);
  useEffect(() => { setBack(paidReturn()); }, []);
  // The mark stayed in the address after the plan showed (Jan 1). A phone that brings the tab back days later loads that address
  // again, and "Payment confirmed" is on screen with no new payment: it reads as a second charge. Once the line has been shown, the
  // mark goes as soon as the page is put away or closed (another app, the screen locked, the tab left behind). While it is being
  // looked at nothing changes, so the line and its button stay.
  useEffect(() => {
    if (!paid) return;
    const forget = () => {
      if (document.visibilityState !== "hidden" && !leaving) return;
      if (window.location.pathname === "/account" && window.location.search.includes("checkout=")) window.history.replaceState(null, "", "/account");   // null: the router takes the new address as its own, and a later refresh of this page does not write the mark back
    };
    let leaving = false;
    const onHide = () => { leaving = true; forget(); leaving = false; };
    document.addEventListener("visibilitychange", forget);
    window.addEventListener("pagehide", onHide);
    return () => { document.removeEventListener("visibilitychange", forget); window.removeEventListener("pagehide", onHide); };
  }, [paid]);
  useEffect(() => {
    if (paid) return;
    let n = 0;
    // `gone`: they left this page while an answer was on its way (Jan 1). It still arrived, and loaded Account over the page they had
    // gone to (or wrote /account into that page's address). `ended`: a slow answer overlapping the next one ran the end twice.
    let gone = false, ended = false;
    const t = setInterval(async () => {
      const m = await loadMe(true);
      if (gone || ended) return;
      if ((m && m.tier !== "free") || ++n >= 30) {
        ended = true;
        clearInterval(t);
        // The page is loaded again for the plan's own lines (its name, the renewal date). With the mark kept (Jan 1): without it this
        // notice and its button were gone exactly when Stripe's confirmation came a moment late, the common case. Once only, so a
        // plan that reads differently on the way back can never turn this into a loop.
        if (m && m.tier !== "free") window.location.replace(onceOnly("checkout-shown") ? "/account?checkout=success" : "/account");
        else { setGaveUp(true); window.history.replaceState(window.history.state, "", "/account"); }
      }
    }, 2000);
    return () => { gone = true; clearInterval(t); };
  }, [paid]);
  return (
    <div className="flex flex-col gap-3 rounded-card border border-accent-border bg-accent-bg px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <p role="status" data-testid="checkout-status" className="text-sm text-accent-soft">
        {/* before the plan shows we can't tell a trial from a payment, so neither waiting line names one. Plain words (Jan 1): it read
            "Confirming with Stripe…", a company name the customer may not know, at the moment they want to hear it worked. */}
        {paid ? checkoutDoneText(me.status === "trialing", ends)
          : gaveUp ? CHECKOUT_UNSEEN
          : "Confirming your plan…"}
      </p>
      {/* The way on (Dec 24: a new customer landed here, on Account, with a line of text and no next step). Its space is held while the
          plan is confirmed, so nothing below moves when it appears. */}
      <Link href={setup ? CHECKOUT_SETUP_HREF : back ?? "/"} onClick={setup ? undefined : forgetPaidReturn /* used once: a later card in this tab starts clean */} data-testid="checkout-next" aria-hidden={!shown} tabIndex={shown ? undefined : -1}
        className={`${btnPrimary} flex-none justify-center ${shown ? "" : "invisible"}`}>{setup ? CHECKOUT_SETUP : back ? CHECKOUT_BACK : CHECKOUT_NEXT}</Link>
    </div>
  );
}

/** `subscribed`: a subscription that bills. Without one the dialog does not speak of cancelling it (Jan 1: a Free account was told
 *  "This cancels your subscription now (no further charges)"). */
export function DeleteAccount({ email, subscribed = true }: { email: string; subscribed?: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const match = typed.trim().toLowerCase() === email.toLowerCase();

  // Every way out forgets what was typed (Jan 2): "Keep my account" left the address in the box, so opening the window again showed
  // "Delete permanently" already lit, two taps from a deleted account. And none of them works while the delete is on its way: the window
  // shut as if the account were kept, then the page jumped to "account deleted" a few seconds later.
  const close = () => { if (busy) return; setOpen(false); setTyped(""); setError(""); };

  async function remove() {
    setBusy(true);
    setError("");
    const res = await fetchEnds("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: typed }) }).catch(() => null);
    if (res?.ok) return window.location.assign("/?deleted=1");
    if (wentToLogin(res)) return;
    setBusy(false);
    if (!res) return setError("We didn't hear back, so it may already be deleted. Reload the page: if you're still signed in, try again.");   // never "couldn't": it may have gone through (Dec 24)
    setError((await res.json().catch(() => null))?.error ?? "Couldn't delete the account. Try again.");
  }

  return (
    <>
      <button type="button" className={`${btnDanger} w-fit`} onClick={() => setOpen(true)}>Delete account…</button>
      <Dialog open={open} onClose={close} locked={busy} title="Delete your account?">
        <p className="text-sm leading-relaxed text-soft">
          {subscribed ? "This cancels your subscription now (no further charges) and permanently deletes" : "This permanently deletes your account:"} your saved views, My list, My bets,
          alerts and settings. Download your data first if you want a copy.
        </p>
        <Field label={`Type ${email} to confirm`} className="[overflow-wrap:anywhere]">
          {(id) => <input id={id} type="email" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className={input} />}
        </Field>
        {error && <p role="alert" className="text-sm text-warning">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn} disabled={busy} onClick={close}>Keep my account</button>
          <button type="button" className={`${btnDanger} !bg-negative !text-white disabled:!bg-muted-bg disabled:!text-muted`} disabled={!match || busy} onClick={remove}>
            {busy ? "Deleting…" : "Delete permanently"}
          </button>
        </div>
      </Dialog>
    </>
  );
}
