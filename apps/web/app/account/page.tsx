// Account (docs/14 §1, T-47): email, plan, billing portal, JSON export, sign out (everywhere), delete.
import { LinkPending } from "@/components/shell/LinkPending";
import { HELPLINE } from "@/lib/helpline";
import { signInClause } from "@/lib/auth/method";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountActions, CheckoutStatus, DeleteAccount } from "@/components/auth/AccountActions";
import { PageTitle } from "@/components/kit";
import { InviteCard } from "@/components/share/InviteScreen";
import { AccountRows } from "@/components/account/AccountRows";
import { SITE } from "@/lib/site";
import { DownloadData } from "@/components/account/DownloadData";
import { McpSetup } from "@/components/account/McpSetup";
import { PauseCard } from "@/components/account/PauseCard";
import { planRenews } from "@/lib/account/pause";
import { siteUrl } from "@/lib/site";
import { isAdminEmail } from "@/lib/admin/core";
import { accountsOffNote, authEnabled, getMe } from "@/lib/auth/server";
import { DEMO_MODE } from "@/lib/config";
import { planLines } from "@/lib/billing/plan-lines";
import { billingMode } from "@/lib/billing/stripe";
import { requestZone } from "@/lib/zone-server";

export const metadata = { title: "Account", robots: { index: false } };
export const dynamic = "force-dynamic";

const PLAN = { free: "Free", pro: "Pro", premium: "Premium" } as const;
// in the viewer's zone (tz cookie / Vercel header), not the server's UTC: a renewal at 02:00 UTC is the evening before in the US
const date = (iso: string | null, timeZone?: string) => {
  if (!iso) return null;
  const opts = { month: "long", day: "numeric", year: "numeric" } as const;
  try { return new Date(iso).toLocaleDateString("en-US", { ...opts, timeZone }); } catch { return new Date(iso).toLocaleDateString("en-US", opts); }
};

export default async function Page({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const { checkout } = await searchParams;
  if (!authEnabled()) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <PageTitle title="Account" sub={accountsOffNote()} />
        <Link href="/settings" className="inline-flex min-h-11 w-fit items-center text-accent-hover underline-offset-4 hover:underline">Open settings<LinkPending late /></Link>
      </div>
    );
  }
  const me = await getMe();
  if (!me.user) redirect("/signup?next=/account");
  const zone = (await requestZone()) ?? undefined;
  const renew = date(me.current_period_end, zone);
  const billing = billingMode() !== null;
  const lines = planLines({ ...me, gift: me.beta });   // the status word, the date line and "Manage billing", right for each state of the plan
  const admin = isAdminEmail(me.user, process.env.ADMIN_EMAILS, DEMO_MODE);

  return (
    <div data-account-page className="mx-auto flex max-w-3xl flex-col gap-8">{/* the footer help line hides while this is on the page (globals.css): the pause card shows it */}
      <PageTitle title="Account">
        {/* #21: settings (display, sizing, topics, notifications, your data) one tap from the account page */}
        <Link href="/settings" data-testid="account-settings" className="inline-flex min-h-11 items-center rounded-input border border-border bg-muted-bg px-4 text-sm font-medium hover:border-accent-border">Settings<LinkPending late /></Link>
        <Link href="/?tour=1" className="inline-flex min-h-11 items-center rounded-input px-3 text-sm text-muted hover:text-text">Replay the tour<LinkPending late /></Link>
        {admin && (
          <Link href="/admin" className="inline-flex min-h-11 items-center rounded-input border border-border bg-muted-bg px-4 text-sm font-medium hover:border-accent-border">Admin panel</Link>
        )}
      </PageTitle>
      {checkout === "success" && <CheckoutStatus ends={renew} />}

      <section aria-label="You" className="flex items-center gap-3.5">
        <span aria-hidden="true" className="flex size-14 flex-none items-center justify-center rounded-full bg-accent-bg font-heading text-2xl font-extrabold text-accent">{(me.user.email?.[0] ?? "?").toUpperCase()}</span>
        <span className="flex min-w-0 flex-col">
          <span data-testid="account-email" className="truncate text-[17px] font-bold">{me.user.email}</span>
          {/* M7: the old Plan card lives here now: the plan, its status and when it renews */}
          <span className="text-sm text-muted"><span data-testid="plan-name">{PLAN[me.tier]}</span> plan{lines.status && <> · <span className={me.status === "past_due" ? "text-warning" : undefined}>{lines.status}</span></>}</span>
          {renew && lines.date && (
            <span data-testid="plan-date" className="text-sm text-muted">
              {lines.date === "ends" ? `Access ends ${renew}` : lines.date === "trial" ? `Trial ends ${renew}` : `Renews ${renew}`}
            </span>
          )}
          {/* Monthly or yearly (Dec 28): after checkout this page named the plan and not the period, so someone who meant monthly and
              got yearly (or the other way) could not tell until the charge. Shown when the subscription says which, for a plan that
              is running: a cancelled one has nothing more to bill, and a gift is not billed. The amount is on Manage billing. */}
          {me.billing_interval && me.tier !== "free" && !me.gift_ends && !me.cancel_at_period_end && (me.status === "active" || me.status === "trialing" || me.status === "past_due") && (
            <span data-testid="plan-period" className="text-sm text-muted">{me.billing_interval === "year" ? "Billed yearly" : "Billed monthly"}{me.status === "trialing" ? " after the trial" : ""}</span>
          )}
        </span>
      </section>
      {/* Just back from paying, before Stripe's confirmation has reached us (Jan 1): "Upgrade to Pro" stood right under "Confirming with
          Stripe…", for someone who had upgraded a moment ago. The page reloads itself once the plan is on. */}
      {me.tier === "free" ? checkout === "success" ? null : (
        <Link href="/pricing" data-testid="account-upgrade" className="flex min-h-16 items-center justify-between gap-3 rounded-card border border-accent bg-surface p-4 hover:bg-surface-2">
          <span className="flex flex-col"><span className="text-[17px] font-bold">Upgrade to Pro</span><span className="text-sm text-muted">Every bet, unlimited checks, alerts</span></span>
          <span aria-hidden="true" className="text-xl text-accent">›</span><LinkPending late />
        </Link>
      ) : (
        <AccountActions kind="billing" tier={me.tier} billing={billing} hasCustomer={lines.billed} giftEnds={date(me.gift_ends ?? null, zone)} />
      )}
      <InviteCard />
      <AccountRows admin={admin} supportEmail={SITE.supportEmail} />
      <p data-testid="account-disclaimer" className="-mt-3 text-xs leading-relaxed text-faint">
        Market analytics, not financial advice. Based on past results. 18+. Gambling problem? Call {HELPLINE.number_display}.
      </p>

      <div id="limits" className="scroll-mt-24"><PauseCard renews={planRenews(me)} /></div>

      {/* M7: the connector steps are not in the Ice mockup: one closed row, not a card of their own */}
      <details data-testid="mcp-details" className="group">
        <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-3 border-b border-border py-2 font-semibold">
          Use Kismet in Claude
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-none text-faint transition-transform group-open:rotate-180"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div className="mt-4"><McpSetup tier={me.tier} url={`${siteUrl()}/api/mcp`} /></div>
      </details>

      {/* Dec 24: a closed row like the one above, not a box of its own */}
      <details data-testid="data-details" className="group -mt-8">
        <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-3 border-b border-border py-2 font-semibold">
          Download my data
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-none text-faint transition-transform group-open:rotate-180"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div className="mt-4 flex flex-col gap-4">
          <p className="text-sm text-soft">Everything saved to your account: settings, saved views, My list, My bets, alerts and plan status.</p>
          <DownloadData />
        </div>
      </details>

      <section aria-label="Sign out" className="flex flex-col gap-2">
        <p data-testid="signin-method" className="text-sm text-soft [overflow-wrap:anywhere]">Signed in as <span className="font-medium text-text">{me.user.email}</span>{signInClause(me.user.method)}.</p>
        <AccountActions kind="signout" tier={me.tier} billing={billing} hasCustomer={lines.billed} />
        <p className="text-xs text-faint">An account can be signed in on up to 3 devices. Signing in on a 4th signs out the oldest.</p>
      </section>

      <section aria-labelledby="del-h" className="flex flex-col gap-4 rounded-card border border-negative/40 p-5 md:p-6">
        <h2 id="del-h" className="text-lg font-semibold">Delete account</h2>
        <p className="text-sm text-soft">
          Cancels any subscription right away and permanently deletes your account and everything saved to it. This can&apos;t be undone.
        </p>
        {/* billed is "has a Stripe customer": a subscription that has already ended is not cancelled by deleting (lib/auth/delete.ts skips it) */}
        <DeleteAccount email={me.user.email} subscribed={lines.billed && me.status !== "canceled"} />
      </section>
    </div>
  );
}
