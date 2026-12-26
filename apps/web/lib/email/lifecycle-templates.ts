// Lifecycle emails (docs/OVERHAUL.md §F4, T-300). Same layout, disclaimer and plain wording as the other mail.
//
// Unsubscribe, and why only the welcome has one:
//   welcome       optional relationship mail → unsubscribe link + List-Unsubscribe header (RFC 8058). The token is the
//                 existing account-wide one (lib/email unsubscribeUrl): it turns off alert emails, the only other
//                 optional mail we send. The welcome itself goes out once, so there is nothing further to stop.
//   trial_ending  required notice: card networks and state automatic-renewal laws expect a reminder before a free
//                 trial turns into a charge. An unsubscribe would let someone switch off the warning the law wants them
//                 to get, so it has none.
//   receipt       transactional (CAN-SPAM 16 CFR 316.3: confirms a transaction the person agreed to) → no unsubscribe.
//   cancel        transactional (confirms the change they asked for, and what they keep until when) → no unsubscribe.
// Every link points at a page of this app (checked against the route list in lifecycle.test.ts).
import { validZone } from "@/lib/zone";
import { siteUrl, type Email } from "./index";
import { layout } from "./templates";

export type PlanName = "Pro" | "Premium";
export const planName = (tier: string | null | undefined): PlanName => (tier === "premium" ? "Premium" : "Pro");

// The member's own day, else New York's. It was UTC's (Dec 25): a trial ending Friday 9 PM in New York read "Saturday", a day after the charge.
const zoneOr = (z?: string | null) => validZone(z) ?? "America/New_York";
const date = (ms: number, z?: string | null) => new Date(ms).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: zoneOr(z) });
const dayNo = (ms: number, z?: string | null) => Date.parse(new Date(ms).toLocaleDateString("en-CA", { timeZone: zoneOr(z) })) / 86_400_000;
/** With the time and its zone named, for a moment that matters: a charge, the end of a plan. */
const moment = (ms: number, z?: string | null) =>
  `${date(ms, z)}, ${new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zoneOr(z), timeZoneName: "short" }).replace(/[\u202f\u00a0]/g, " ")}`;
/** Cents → "$1,234.56" (CLAUDE.md rule 6). */
export const amount = (cents: number, currency = "usd") =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: 2 });

const NOTICE = "This is a notice about your Kismet subscription, so it has no unsubscribe link.";

export function welcomeEmail(to: string, unsubscribeUrl: string): Email {
  const subject = "Welcome to Kismet: how to read a bet card";
  const { html, text } = layout(
    "Welcome to Kismet",
    [
      "Each card is one bet, in plain words, like “Texans to win”.",
      "“72% chance” is how likely it is to win. “pays 1.38x” is what $1 turns into if it does. A chance is not a promise: any single bet can lose.",
      "Tap “Why this bet?” to see where the chance comes from.",
    ],
    { href: `${siteUrl()}/`, label: "See today's most likely bets" },
    unsubscribeUrl,
    "You get this once, because you created a Kismet account.",
  );
  return { to, subject, html, text, unsubscribeUrl };
}

export function trialEndingEmail(i: { to: string; plan: PlanName; endsAt: number; now: number; timeZone?: string | null }): Email {
  const days = dayNo(i.endsAt, i.timeZone) - dayNo(i.now, i.timeZone);   // by the calendar, so it agrees with the date below
  const when = days < 1 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
  const subject = `Your Kismet ${i.plan} trial ends ${when}`;
  const { html, text } = layout(
    subject,
    [
      `Your free ${i.plan} trial ends on ${moment(i.endsAt, i.timeZone)}. After that, the card you added is charged for ${i.plan} at the price you chose at checkout, and the plan renews until you cancel.`,
      "To cancel: open your account, tap Manage billing and cancel there. Cancel before the trial ends and you won't be charged.",
      "Want to keep it? Do nothing.",
    ],
    { href: `${siteUrl()}/account`, label: "Manage or cancel" },
    null,
    `You get this because your Kismet ${i.plan} trial is ending. ${NOTICE}`,
  );
  return { to: i.to, subject, html, text };
}

export function receiptEmail(i: { to: string; plan: PlanName; cents: number; currency?: string; paidAt: number; invoice?: string | null; timeZone?: string | null }): Email {
  const subject = `Receipt: ${amount(i.cents, i.currency)} for Kismet ${i.plan}`;
  const { html, text } = layout(
    "Thanks, your payment went through",
    [
      `We charged ${amount(i.cents, i.currency)} for Kismet ${i.plan} on ${date(i.paidAt, i.timeZone)}.${i.invoice ? ` Invoice ${i.invoice}.` : ""}`,
      "Every invoice and receipt is in your account under Manage billing, where you can also change or cancel your plan.",
    ],
    { href: `${siteUrl()}/account`, label: "Open your account" },
    null,
    `You get this because you paid for a Kismet subscription. ${NOTICE}`,
  );
  return { to: i.to, subject, html, text };
}

export function cancelEmail(i: { to: string; plan: PlanName; endsAt: number | null; now: number; timeZone?: string | null }): Email {
  const keeps = i.endsAt !== null && i.endsAt > i.now;
  const subject = keeps ? `Your Kismet ${i.plan} plan is canceled` : `Your Kismet ${i.plan} plan has ended`;
  const { html, text } = layout(
    subject,
    keeps
      ? [`You keep ${i.plan} until ${moment(i.endsAt!, i.timeZone)}. You won't be charged again.`, "After that your account moves to Free. Your saved views and lists stay."]
      : ["You won't be charged again. Your account is on Free now; your saved views and lists stay."],
    { href: `${siteUrl()}/pricing`, label: keeps ? "Changed your mind? See plans" : "See plans" },
    null,
    `You get this because your Kismet subscription was canceled. ${NOTICE}`,
  );
  return { to: i.to, subject, html, text };
}
