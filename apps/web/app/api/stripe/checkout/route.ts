// Start an upgrade (docs/08): Stripe Checkout session, or a Payment Link with the user attached.
// Never grants access itself; the tier changes only when the webhook arrives.
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { guard } from "@/lib/abuse";
import { getUser, sameOrigin, supabaseServer } from "@/lib/auth/server";
import { ALREADY_PAYING, JUST_PAID, PRICE_KEYS, alreadyPaying, billingMode, clientRef, closeOtherCheckouts, paymentLinkUrl, priceId, stripeClient } from "@/lib/billing/stripe";
import { readJson, TOO_LARGE, tooLarge } from "@/lib/body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ price: z.enum(PRICE_KEYS) }).strict();

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const raw = await readJson(req, 4_096);   // RT-12: bounded
  if (raw === TOO_LARGE) return tooLarge();
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "Unknown plan" }, { status: 400 });
  const mode = billingMode();
  if (!mode) return Response.json({ error: "Billing is not set up yet" }, { status: 503 });
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in first", login: "/login?next=/pricing" }, { status: 401 });
  const refused = await guard(req, "checkout", user.id);   // BotID + 10/hour per account
  if (refused) return refused;

  const { price } = parsed.data;
  const { data: sub, error: unread } = await (await supabaseServer())
    .from("subscriptions").select("stripe_customer_id, trialed_at, status, stripe_subscription_id").eq("user_id", user.id).maybeSingle();
  // The plan could not be read (the database had a bad moment). Going on treated the account as brand new: a paying account got a second
  // subscription's payment page, and one that had used its trial got another 7 free days (Dec 26). No answer is not "no plan".
  if (unread) {
    console.error("[stripe] checkout: plan not read", unread.message);
    return Response.json({ error: "Couldn't start checkout. Try again." }, { status: 503 });
  }
  // One subscription per account (Dec 25). The pricing page already sends a paying account to the billing portal, but only the page
  // knew: a second tab that still showed Free, or a request made by hand, got a second subscription's payment page. Before the payment
  // link too: that is a checkout as well.
  if (alreadyPaying(sub)) return Response.json({ error: ALREADY_PAYING, account: "/account" }, { status: 409 });
  if (mode === "links") return Response.json({ url: paymentLinkUrl(price, user) });

  const origin = new URL(req.url).origin;
  try {
    // The same plan opened in two tabs is one payment page, not two that can both be paid: Stripe answers a repeated key with the first
    // session. The key is the request itself, so a new plan, a used trial or a new hour (the signed reference) gets a page of its own.
    const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    const params = {
      mode: "subscription" as const,
      line_items: [{ price: priceId(price), quantity: 1 }],
      client_reference_id: clientRef(user.id, hour) ?? undefined,   // signed (RT-05), one verification path with Links
      ...(sub?.stripe_customer_id ? { customer: sub.stripe_customer_id } : { customer_email: user.email || undefined }),
      subscription_data: { metadata: { user_id: user.id }, ...(sub?.trialed_at ? {} : { trial_period_days: 7 }) },
      success_url: `${origin}/account?checkout=success`,
      // Which plan was left (Jan 1): "Back" on Stripe's page landed on a Pricing that said nothing and had gone back to Pro and Yearly,
      // so someone who had been buying Premium was offered Pro. Pricing reads this once and takes it out of the address (Plans.tsx).
      cancel_url: `${origin}/pricing?left=${price}`,
    };
    const idempotencyKey = `checkout-${createHash("sha256").update(JSON.stringify([user.id, sub?.stripe_subscription_id ?? null, params])).digest("hex")}`;
    const create = (key: string) => stripeClient()!.checkout.sessions.create(params, { idempotencyKey: key });
    // Stripe repeats a failed answer (5xx) for a repeated key too, so one bad moment there would keep this plan shut until the hour ends.
    // Once more with a key of its own: whatever the failed try made, nobody was given its address.
    let session = await create(idempotencyKey).catch((e: unknown) => {
      if (((e as { statusCode?: number } | null)?.statusCode ?? 0) >= 500) return create(randomUUID());
      throw e;
    });
    // One payment page per account (Jan 1): the ones opened before this are closed, so only this one can be paid.
    const mine = { userId: user.id, customer: sub?.stripe_customer_id };
    let kept = (await closeOtherCheckouts(stripeClient()!, mine, session)).keep;
    // Stripe answers a repeated key with its first answer, so this can be a page that was closed since (Pro, then Premium, then Pro again
    // within the hour): it says "open" and is not. It is replaced, under a key made from the closed page, so two tabs asking at once
    // still get one page between them; that one can have been closed in its turn, hence the few rounds.
    for (let i = 0; kept === "expired" && i < 4; i++) {
      session = await create(i < 3 ? `${idempotencyKey}-after-${session.id}` : randomUUID());
      kept = (await closeOtherCheckouts(stripeClient()!, mine, session)).keep;
    }
    // Paid already, and the webhook has not told us yet (a stale tab, the Back button): never a second page to pay on.
    if (kept === "complete") return Response.json({ error: JUST_PAID, account: "/account" }, { status: 409 });
    return Response.json({ url: session.url });
  } catch (e) {
    console.error("[stripe] checkout failed", e instanceof Error ? e.message : e);
    return Response.json({ error: "Couldn't start checkout. Try again." }, { status: 502 });
  }
}
