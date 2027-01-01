// Stripe billing (docs/08 § Billing, docs/14 §2, docs/15 § Billing). Server only.
// Two modes, picked by config: Checkout (keys + price ids in env) or Payment Links (config/site.json).
// Either way the tier is written only here, from verified webhook events.
import { e2eMockOn } from "@/lib/e2e-mock";
import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import Stripe from "stripe";
import { site } from "@/lib/site";
import type { Tier } from "@/lib/entitlements";
import { sendEmail, unsubscribeUrl } from "@/lib/email";
import { paymentFailedEmail } from "@/lib/email/templates";
import { afterBillingEvent } from "@/lib/email/lifecycle";

export const PRICE_KEYS = ["pro_monthly", "pro_yearly", "premium_monthly", "premium_yearly"] as const;
export type PriceKey = (typeof PRICE_KEYS)[number];

const PRICE_ENV: Record<PriceKey, string> = {
  pro_monthly: "STRIPE_PRICE_PRO_MONTHLY", pro_yearly: "STRIPE_PRICE_PRO_YEARLY",
  premium_monthly: "STRIPE_PRICE_PREMIUM_MONTHLY", premium_yearly: "STRIPE_PRICE_PREMIUM_YEARLY",
};
export const priceId = (k: PriceKey) => process.env[PRICE_ENV[k]] ?? "";
const links = () => site.stripe.paymentLinks as Record<PriceKey, string>;

/** Stripe API client, or null when STRIPE_SECRET_KEY is empty. STRIPE_API_BASE (dev/e2e only) points it at a mock. */
export function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  const base = (process.env.NODE_ENV !== "production" || e2eMockOn()) && process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null;
  return new Stripe(key, base
    ? { host: base.hostname, port: Number(base.port), protocol: base.protocol.replace(":", "") as "http" | "https", maxNetworkRetries: 0 }
    : { maxNetworkRetries: 2 });
}

/** "checkout" when keys + all 4 price ids are set (preferred), "links" when all 4 payment links are, else null. */
export function billingMode(): "checkout" | "links" | null {
  if (!process.env.STRIPE_WEBHOOK_SECRET) return null;
  if (site.stripe.mode !== "links" && process.env.STRIPE_SECRET_KEY && PRICE_KEYS.every(priceId)) return "checkout";
  if (PRICE_KEYS.every((k) => links()[k])) return "links";
  return null;
}

// 7 days (RT3-09): a Checkout Session lives at most 24 h, but a Payment Link tab never expires, and a payer who comes
// back to it days later must still be upgraded. The MAC still binds the ref to one user; the window only limits replay.
export const CLIENT_REF_TTL_MS = 7 * 86_400_000;
const refMac = (secret: string, body: string) =>
  createHmac("sha256", createHash("sha256").update(`me:cref:${secret}`).digest()).update(body).digest("hex");

/** Signed client_reference_id (RT-05): `<user id>_<expiry ms>_<hex HMAC>`, keyed by the webhook secret.
 *  Stripe allows only letters, digits, - and _ there, so not the seal() format. Null without a secret. */
export function clientRef(userId: string, now = Date.now(), secret = process.env.STRIPE_WEBHOOK_SECRET): string | null {
  if (!secret || !/^[A-Za-z0-9-]{1,64}$/.test(userId)) return null;
  const body = `${userId}_${now + CLIENT_REF_TTL_MS}`;
  return `${body}_${refMac(secret, body)}`;
}

/** The user id in a reference we signed and that hasn't expired, else null (a raw or edited id is never trusted). */
export function verifyClientRef(ref: string | null | undefined, now = Date.now(), secret = process.env.STRIPE_WEBHOOK_SECRET): string | null {
  const m = ref && secret ? /^([A-Za-z0-9-]{1,64})_(\d{1,15})_([0-9a-f]{64})$/.exec(ref) : null;
  if (!m || Number(m[2]) < now) return null;
  const want = Buffer.from(refMac(secret!, `${m[1]}_${m[2]}`), "hex");
  return timingSafeEqual(want, Buffer.from(m[3]!, "hex")) ? m[1]! : null;
}

/** What Stripe says of the page to keep: still payable, closed since, or already paid. */
export type KeptCheckout = "open" | "expired" | "complete";
/** Short and without retries: this is housekeeping on the way to the payment page, and Stripe being slow must not hold that up. */
const QUICK = { timeout: 4_000, maxNetworkRetries: 0 };

/** Closes this account's other unpaid payment pages (Jan 1). A page left open stayed payable for a day: Pro opened and left, Premium
 *  bought in another tab, then the Pro page paid too, and the account held two subscriptions. `keep` is the page just handed out.
 *  A page is ours to close only if it carries a reference we signed for this user, and only if it is not newer than `keep` (two tabs
 *  starting at once would otherwise close each other's). With a Stripe customer the list is that customer's; a first purchase has
 *  none yet, so it is the open pages of the last day (a page lives 24 hours), at most `scan` of them.
 *  `keep` in the answer: Stripe answers a repeated request with its first answer, so the page handed out can be one that was closed
 *  or paid since and still reads "open". When it is not on Stripe's list of open pages, Stripe is asked for it by id: "expired" → the
 *  caller makes a new one; "complete" → it was paid (the webhook may not have landed yet), and a second page must not be offered.
 *  Best effort and short: any failure or a slow Stripe is logged, closes nothing more, and reads as "open", so the checkout goes on. */
export async function closeOtherCheckouts(stripe: Stripe, who: { userId: string; customer?: string | null }, keep: { id: string; created?: number | null }, secret = process.env.STRIPE_WEBHOOK_SECRET, scan = 300, patienceMs = 8_000): Promise<{ closed: number; keep: KeptCheckout }> {
  const out: { closed: number; keep: KeptCheckout } = { closed: 0, keep: "open" };
  const work = (async () => {
    const since = Math.floor(Date.now() / 1000) - 86_400;
    const open = await stripe.checkout.sessions
      .list({ status: "open", limit: 100, ...(who.customer ? { customer: who.customer } : { created: { gte: since } }) }, QUICK)
      .autoPagingToArray({ limit: scan });
    if (!open.some((s) => s.id === keep.id)) {
      try {
        const got = await stripe.checkout.sessions.retrieve(keep.id, undefined, QUICK);
        if (got.status === "expired") out.keep = "expired";
        else if (got.status === "complete") out.keep = "complete";
      } catch (e) { console.warn("[stripe] could not read the checkout to keep", keep.id, e instanceof Error ? e.message : e); }
    }
    const older = open.filter((s) => s.id !== keep.id && !(typeof keep.created === "number" && s.created > keep.created)
      && verifyClientRef(s.client_reference_id, Date.now(), secret) === who.userId);
    const done = await Promise.allSettled(older.map((s) => stripe.checkout.sessions.expire(s.id, undefined, QUICK)));
    done.forEach((d, i) => {
      if (d.status === "fulfilled") out.closed++;
      else console.warn("[stripe] could not close an older checkout", older[i]!.id, d.reason instanceof Error ? d.reason.message : d.reason);   // paid or gone meanwhile
    });
  })().catch((e: unknown) => { console.error("[stripe] older checkouts not listed", e instanceof Error ? e.message : e); });
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([work, new Promise<void>((r) => { timer = setTimeout(() => { console.error("[stripe] closing older checkouts took too long"); r(); }, patienceMs); })]);
  clearTimeout(timer);
  return { ...out };
}

/** Every subscription of this account that Stripe would still bill: trial, paid, payment failing, or waiting for its first payment.
 *  Asked of Stripe itself, not of our own row (Jan 1). The row names one subscription, and only once the webhook has landed, so
 *  "Delete account" right after paying (no row yet), or on an account that holds two, left a subscription billing a card for an
 *  account that no longer existed, with no way back in to cancel it.
 *  Two places are looked in, always both: the account's Stripe customer, if it has one, and the payment pages of the last day that
 *  carry a reference we signed for this user (a first purchase the webhook has not reported; a payment link paid under a second
 *  customer). Never anyone else's: a page counts only with that signed reference.
 *  A customer Stripe no longer has is "none there". Any other failure throws: the caller must not take it for "nothing to cancel".
 *  Bounded (`BRIEF`): someone is waiting on "Delete permanently", and a slow Stripe must end in "try again", not a hung page. */
const ENDED = new Set(["canceled", "incomplete_expired"]);
const BRIEF = { timeout: 8_000, maxNetworkRetries: 1 };
export async function liveSubscriptionIds(stripe: Stripe, who: { userId: string; customer?: string | null }, secret = process.env.STRIPE_WEBHOOK_SECRET, now = Date.now(), scan = 300): Promise<string[]> {
  const ids = new Set<string>();
  if (who.customer) {
    const subs = await stripe.subscriptions.list({ customer: who.customer, status: "all", limit: 100 }, BRIEF).autoPagingToArray({ limit: 100 })
      .catch((e: unknown) => { if ((e as { code?: string } | null)?.code === "resource_missing") return []; throw e; });
    for (const x of subs) if (!ENDED.has(x.status)) ids.add(x.id);
  }
  const paid = await stripe.checkout.sessions.list({ status: "complete", limit: 100, created: { gte: Math.floor(now / 1000) - 86_400 } }, BRIEF).autoPagingToArray({ limit: scan });
  for (const cs of paid) {
    const id = typeof cs.subscription === "string" ? cs.subscription : cs.subscription?.id;
    if (!id || ids.has(id) || verifyClientRef(cs.client_reference_id, now, secret) !== who.userId) continue;
    const sub = typeof cs.subscription === "object" && cs.subscription ? cs.subscription : await stripe.subscriptions.retrieve(id, undefined, BRIEF)
      .catch((e: unknown) => { if ((e as { code?: string } | null)?.code === "resource_missing") return null; throw e; });   // gone there: this one only, the ones found above still count
    if (sub && !ENDED.has(sub.status)) ids.add(id);
  }
  return [...ids];
}

/** Payment Link with the user attached (signed, RT-05) so the webhook can match them (docs/14 §2). */
export function paymentLinkUrl(k: PriceKey, user: { id: string; email: string }): string {
  const u = new URL(links()[k]);
  const ref = clientRef(user.id);
  if (ref) u.searchParams.set("client_reference_id", ref);
  if (user.email) u.searchParams.set("prefilled_email", user.email);
  return u.toString();
}

/** Tier for a price: env price ids first, then price metadata.tier, then the amount (Payment Links have no ids in env). */
/** Yearly amounts before Nov 20 (Pro $99.99, Premium $169.99): subscriptions bought at them still map to their tier. */
const LEGACY_CENTS: Record<number, Tier> = { 9999: "pro", 16999: "premium" };

export function tierFromPrice(p: { id: string; unit_amount?: number | null; metadata?: Record<string, string> | null } | null | undefined): Tier | null {
  if (!p) return null;
  for (const k of PRICE_KEYS) if (priceId(k) && priceId(k) === p.id) return k.startsWith("premium") ? "premium" : "pro";
  const meta = p.metadata?.tier;
  if (meta === "pro" || meta === "premium") return meta;
  const hit = PRICE_KEYS.find((k) => Math.round(site.prices_usd[k] * 100) === p.unit_amount);   // in cents, no float equality
  if (hit) return hit.startsWith("premium") ? "premium" : "pro";
  return (p.unit_amount != null && LEGACY_CENTS[p.unit_amount]) || null;
}

const PAYING = new Set(["trialing", "active", "past_due"]);

/** The account has a live Stripe subscription (trial, paid, or a failed payment still being retried). Its plan changes go through the
 *  billing portal; a new checkout would be a second subscription, billed as well. */
export const alreadyPaying = (sub: { status?: string | null; stripe_subscription_id?: string | null } | null | undefined): boolean =>
  !!sub?.stripe_subscription_id && PAYING.has(sub.status ?? "");
/** What checkout answers to an account that already has one (409). */
/** Paid a moment ago, and Stripe's confirmation has not landed (the Back button, a stale tab). ALREADY_PAYING sent them to "Manage
 *  billing", a button the Account page does not have until that confirmation is in (Jan 1). */
export const JUST_PAID = "Your payment went through. Your plan will show on your Account page in a minute.";
export const ALREADY_PAYING = "You already have a plan. To change or cancel it, open Manage billing on your Account page.";

type PriceLike = { id: string; recurring?: { interval?: string; interval_count?: number } | null } | null | undefined;
/** F15: how often the plan bills, for the admin's MRR: Stripe's recurring interval, else which env price id it is. */
export function intervalOf(p: PriceLike): "month" | "year" | null {
  if (!p) return null;
  const r = p.recurring;
  if (r?.interval && (r.interval_count ?? 1) === 1 && (r.interval === "month" || r.interval === "year")) return r.interval;
  for (const k of PRICE_KEYS) if (priceId(k) && priceId(k) === p.id) return k.endsWith("_yearly") ? "year" : "month";
  return null;
}

/** What the admin's daily revenue needs from an event: cents paid and the Stripe customer. */
export interface LedgerExtra { amount_cents?: number | null; customer?: string | null }

export interface SubscriptionRow {
  stripe_customer_id: string; stripe_subscription_id: string; tier: Tier; status: string;
  current_period_end: string | null; cancel_at_period_end: boolean; trialed_at?: string;
  /** F15 (20261127000000_subscription_interval.sql); left out when unknown. */
  billing_interval?: "month" | "year";
}

/** What the webhook needs from the database. Production: supabaseBillingDb() (service role). Tests: in memory. */
export interface BillingDb {
  seen(eventId: string): Promise<boolean>;
  /** `extra`: the revenue ledger (F15), set for invoice.paid only. */
  markSeen(eventId: string, type: string, extra?: LedgerExtra): Promise<void>;
  linkCustomer(userId: string, customerId: string): Promise<void>;
  userForCustomer(customerId: string): Promise<string | null>;
  /** The user's linked Stripe customer and subscription status, if any. */
  customerOf(userId: string): Promise<{ customer: string | null; status: string | null }>;
  emailFor(userId: string): Promise<string | null>;
  upsertSubscription(userId: string, row: SubscriptionRow): Promise<void>;
  /** F13: ask again for the user's invite reward (grant_invite_reward; a no-op unless it was put off and is now due). */
  retryInviteReward?(userId: string): Promise<void>;
}

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id ?? null);

/** Subscription → row. tier = free unless status is trialing/active/past_due (docs/08). */
export function subscriptionRow(sub: Stripe.Subscription): SubscriptionRow {
  const item = sub.items?.data?.[0];
  const loose = sub as unknown as { current_period_end?: number };
  const end = loose.current_period_end ?? (item as unknown as { current_period_end?: number } | undefined)?.current_period_end;
  const tier = PAYING.has(sub.status) ? tierFromPrice(item?.price) ?? "free" : "free";
  return {
    stripe_customer_id: idOf(sub.customer)!,
    stripe_subscription_id: sub.id,
    tier, status: sub.status,
    current_period_end: end ? new Date(end * 1000).toISOString() : null,
    cancel_at_period_end: !!sub.cancel_at_period_end,
    ...(sub.trial_start ? { trialed_at: new Date(sub.trial_start * 1000).toISOString() } : {}),
    ...(intervalOf(item?.price) ? { billing_interval: intervalOf(item?.price)! } : {}),
  };
}

export class RetryLater extends Error {}

async function applySubscription(db: BillingDb, sub: Stripe.Subscription, userHint?: string | null) {
  const row = subscriptionRow(sub);
  const userId = userHint ?? sub.metadata?.user_id ?? (await db.userForCustomer(row.stripe_customer_id));
  // Payment Links: subscription events can beat checkout.session.completed. 500 → Stripe retries later.
  if (!userId) throw new RetryLater(`no user for customer ${row.stripe_customer_id}`);
  await db.upsertSubscription(userId, row);
  // F13: a reward put off while the user had paid Premium or a trial is due once that ends. Ask now rather than at
  // their next sign-in. Best effort: the next sign-in still asks, so a failure here never makes Stripe retry.
  if (row.tier !== "premium" && db.retryInviteReward) {
    await db.retryInviteReward(userId).catch((e) => console.warn("[stripe] invite reward retry failed", e instanceof Error ? e.message : e));
  }
}

const TIER_RANK: Record<Tier, number> = { free: 0, pro: 1, premium: 2 };

/** Stripe doesn't deliver events in order, and a user can hold more than one subscription over time (cancel Pro, buy
 *  Premium; a late event for the old one arrives). So the tier comes from the customer's subscriptions as Stripe holds
 *  them now, not from the event: the paying one with the highest plan (newest on a tie); if none is paying, the
 *  event's subscription as Stripe has it (or the event, if Stripe no longer lists it). Errors retry (500). */
async function currentSubscription(stripe: Stripe | null, fromEvent: Stripe.Subscription): Promise<Stripe.Subscription> {
  if (!stripe) return fromEvent;
  const customer = idOf(fromEvent.customer);
  if (!customer) return fromEvent;
  const { data } = await stripe.subscriptions.list({ customer, status: "all", limit: 100 });
  const rank = (x: Stripe.Subscription) => TIER_RANK[subscriptionRow(x).tier as Tier];
  const paying = data.filter((x) => PAYING.has(x.status)).sort((a, b) => rank(b) - rank(a) || (b.created ?? 0) - (a.created ?? 0));
  return paying[0] ?? data.find((x) => x.id === fromEvent.id) ?? fromEvent;
}

export async function handleEvent(event: Stripe.Event, db: BillingDb, stripe: Stripe | null, secret?: string): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      // Only a reference we signed for this user (RT-05): a Payment Link's id is a URL parameter anyone can edit.
      const userId = verifyClientRef(s.client_reference_id, Date.now(), secret);
      const customer = idOf(s.customer);
      if (!userId || !customer) {
        if (s.client_reference_id) console.warn("[stripe] checkout with an unsigned or expired client_reference_id ignored", s.id);
        return;   // not ours (no verified user attached)
      }
      const had = await db.customerOf(userId);
      if (had.customer && had.customer !== customer && had.status && PAYING.has(had.status)) {
        console.error("[stripe] refusing to re-link a user with another active customer", s.id);
        return;
      }
      await db.linkCustomer(userId, customer);
      const subId = idOf(s.subscription);
      // A retried checkout for an earlier, since-canceled subscription must not override the one they pay for now.
      if (subId && stripe) await applySubscription(db, await currentSubscription(stripe, await stripe.subscriptions.retrieve(subId)), userId);
      return;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return applySubscription(db, await currentSubscription(stripe, event.data.object));
    case "invoice.payment_failed": {
      const customer = idOf(event.data.object.customer);
      const userId = customer && (await db.userForCustomer(customer));
      const email = userId && (await db.emailFor(userId));
      if (email) await sendEmail(paymentFailedEmail(email, unsubscribeUrl(userId)));
      return;
    }
    case "invoice.paid": {   // T-299/T-300: funnel "paid" + receipt in afterBillingEvent; listed so ops/stripe-setup.mjs subscribes
      const inv = event.data.object;
      const customer = idOf(inv.customer);
      // A charge can beat the event that links the customer (no-trial checkout, Payment Links): 500 → Stripe retries.
      if (inv.amount_paid > 0 && customer && !(await db.userForCustomer(customer))) throw new RetryLater(`no user for customer ${customer}`);
      return;
    }
    default:
      return;
  }
}

/** invoice.paid: the cents actually paid (a whole number, else null) and the customer, for the events table's amount_cents. */
export function ledgerExtra(event: Stripe.Event): LedgerExtra | undefined {
  if (event.type !== "invoice.paid") return undefined;
  const inv = event.data.object;
  const cents = Number.isSafeInteger(inv.amount_paid) && inv.amount_paid >= 0 ? inv.amount_paid : null;
  return { amount_cents: cents, customer: idOf(inv.customer) };
}

/** Verify (raw body, signature, 5-minute timestamp tolerance), dedupe by event.id, apply. */
export async function handleWebhook(req: Request, db: BillingDb, stripe: Stripe | null, secret = process.env.STRIPE_WEBHOOK_SECRET): Promise<Response> {
  const sig = req.headers.get("stripe-signature");
  if (!secret || !sig) return Response.json({ error: "Not configured or unsigned" }, { status: 400 });
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(raw, sig, secret, 300);
  } catch {
    return Response.json({ error: "Bad signature" }, { status: 400 });
  }
  if (await db.seen(event.id)) return Response.json({ received: true, duplicate: true });
  try {
    await handleEvent(event, db, stripe, secret);
  } catch (e) {
    console.error("[stripe] webhook failed", event.type, event.id, e instanceof Error ? e.message : e);
    return Response.json({ error: "Retry" }, { status: 500 });
  }
  await afterBillingEvent(event, db);   // T-299/T-300: funnel steps and lifecycle emails; never throws
  await db.markSeen(event.id, event.type, ledgerExtra(event));   // after success, so a failed event is retried
  return Response.json({ received: true });
}
