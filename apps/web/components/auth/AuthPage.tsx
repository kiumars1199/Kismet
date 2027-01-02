// /login and /signup (docs/19 P2, T-275): optional Google, then email + password or an email link, behind the 18+ and
// Terms box. The password tab signs in on /login and creates an account on /signup; the email link does either.
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { accountsOffNote, authEnabled, getUser, safeNext } from "@/lib/auth/server";
import { calmDestination } from "@/lib/auth/calm-destination";
import { BetLine, KALSHI_BET_LEDE } from "@/components/auth/BetLine";
import { LinkPending } from "@/components/shell/LinkPending";   // "Log in" / "Sign up" under the form: the other page's shape while it loads (Dec 27)
import { signupBetGone, signupBetTitle } from "@/lib/teaser";
import { FREE_BETS_LINE } from "@/lib/entitlements";
import { SITE } from "@/lib/site";
import { usd } from "@/lib/format";

const ERRORS: Record<string, string> = {
  terms: "Tick the box to confirm you're 18 or older and agree to the Terms.",
  // The form opens on "Email link" (Dec 28): the message told them to tap it, one more step for the one thing nearly all of them need.
  link: "That link didn't work. It may have expired or been used already. Type your email to get a new one, or log in with your password.",
  reset: "That password-reset link didn't work. It may have expired or been used already. Type your email and tap “Forgot password?” to get a new one.",
  google: "Google sign-in didn't start. Try again, or use your email.",
  "google-back": "Google sign-in wasn't finished. Try again, or use your email.",
  rate: "Too many sign-in tries. Wait a minute and try again.",
  // the link was not tried at all (too many at once), so it is still good: nothing to request again (Jan 2)
  held: "We couldn't check that link just now. Wait a minute, then tap the link in your email again: it still works.",
  unavailable: "Sign-in isn't available right now. Try again in a minute.",
  closed: "New sign-ups are paused right now. Existing accounts can still log in.",
  others: "You're signed out on this device, but we couldn't sign out your other devices just now. Log in and tap \"Sign out everywhere\" again.",
};

/** The second sentence under "Create your free account": what each of those bets shows. */
export const SIGNUP_GETS = "Each with its chance to win and what $10 pays.";
const COPY = {
  login: {
    title: "Log in",
    lede: "Welcome back. Log in with your email and password, or get a sign-in link by email.",
    other: { q: "New to Kismet?", label: "Create a free account", href: "/signup" },
  },
  signup: {
    title: "Create your free account",
    // what a new visitor gets, in the front page's words ("Save views and keep My list on every device" named two things they haven't met: Dec 24)
    lede: `${FREE_BETS_LINE}, free, no card. ${SIGNUP_GETS}`,
    other: { q: "Already have an account?", label: "Log in", href: "/login" },
  },
} as const;

/** Audit, Dec 12: a sign-up wall names what the visitor tapped, not only the generic pitch. By the page `next` points at. */
const WALL: [RegExp, string][] = [
  [/^\/markets(?:[/?#]|$)/, "Sign up free to browse every bet."],
  [/^\/combos(?:[/?#]|$)/, "Sign up free to build a parlay."],
  [/^\/(?:watchlist|bets)(?:[/?#]|$)/, "Sign up free to keep My list on every device."],
  [/^\/m\//, "Sign up free to see this bet: its chance, its price and what it pays."],
  // Jan 2: a link to a group of bets (one game's, one question's) opened the plain pitch, as if the visitor had tapped nothing
  [/^\/event\//, "Sign up free to see these bets: each one's chance, its price and what it pays."],
  [/^\/alerts(?:[/?#]|$)/, "Sign up free to set alerts."],
  [/^\/(?:dashboards|settings|account)(?:[/?#]|$)/, "Sign up free to save your settings."],
];
/** In place of "Sign up free to see this bet…" when the link is to a Kalshi bet that is not open (lib/teaser.ts signupBetGone): the
 *  page does not promise a bet that signing up will not show. */
export const BET_GONE_LINE = "That bet isn't open any more, or its link is incomplete. Sign up free to see today's bets.";
export const wallLine = (next: string): string | null => WALL.find(([re]) => re.test(next))?.[1] ?? null;

/** "Start trial" on a plan sends a signed-out visitor here first (Plans.tsx: ?next=/pricing?start=pro_yearly). The page then said
 *  "free, no card" and nothing about the plan they had just picked, one screen before a checkout that asks for a card (Dec 23).
 *  The plan's name, or null when `next` is not a trial start. Same shape as Plans.tsx START. */
export const trialPlan = (next: string): "Pro" | "Premium" | null => {
  const m = /^\/pricing\?start=(pro|premium)_(?:monthly|yearly)$/.exec(next);
  return m ? (m[1] === "pro" ? "Pro" : "Premium") : null;
};
/** Under the heading for someone who came from a friend's invite link (app/invite/[code]): that they were invited, and what Kismet is. */
export const INVITED_LINE = "A friend invited you. Kismet shows today's bets most likely to win.";
/** Under "Log in" for someone whose session ended (signed out from another device, or it ran out) and who then opened one of their pages:
 *  middleware.ts sends them here with ended=1. Without it, the page they tapped had just turned into a login form with no reason given. */
export const ENDED_LINE = "You were signed out. Log in to pick up where you left off.";
/** Under "Log in" for someone back from checkout in a browser that isn't signed in (lib/auth/public-paths.ts). It doesn't say the payment
 *  went through: the address alone doesn't prove one. */
export const PAID_LINE = "Just finished checkout? Log in to see your plan.";
export const trialWall = (plan: string) => `Create your account, then start your ${plan} trial.`;
/** `then`: what the plan costs after the trial, for the period picked on Pricing ("$11.99 a month"). Pro monthly and Pro yearly read
 *  the same here (Jan 2): someone who meant monthly had no way to see that yearly was what checkout would open. */
export const trialLede = (plan: string, then?: string | null) => `Your account is free. Checkout for your ${plan} trial opens next: the first 7 days are free${then ? `, then ${then},` : ","} and you can cancel anytime.`;
/** "$11.99 a month" / "$119.99 a year" for the plan and period in a trial start's address; null for anything else. */
export const trialThen = (next: string): string | null => {
  const m = /^\/pricing\?start=(pro|premium)_(monthly|yearly)$/.exec(next);
  if (!m) return null;
  const price = SITE.prices[`${m[1]}_${m[2]}` as "pro_monthly" | "pro_yearly" | "premium_monthly" | "premium_yearly"];
  return `${usd(price)} a ${m[2] === "yearly" ? "year" : "month"}`;
};

export async function AuthPage({ mode, searchParams }: {
  mode: keyof typeof COPY;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  // Already signed in: nobody arrives here by signing in (that goes straight to `next`), only by Back or an old link. So this forward
  // never opens a plan's checkout by itself (Dec 25: Back, twice, from the payment page came through here and opened another one).
  if (await getUser()) redirect(calmDestination(next));
  const c = COPY[mode];
  const betTitle = mode === "signup" ? await signupBetTitle(next) : null;   // from the store by id, never from the URL
  const plan = mode === "signup" ? trialPlan(next) : null;
  const gone = mode === "signup" && !betTitle ? await signupBetGone(next).catch(() => false) : false;
  const wall = mode === "signup" && !betTitle ? (gone ? BET_GONE_LINE : plan ? trialWall(plan) : wallLine(next) ?? (sp.invited === "1" ? INVITED_LINE : null)) : null;
  const ended = mode === "login" && sp.ended === "1";
  const paid = mode === "login" && next === "/account?checkout=success";
  const other = next === "/" ? c.other.href : `${c.other.href}?next=${encodeURIComponent(next)}`;

  const lede = plan ? trialLede(plan, trialThen(next)) : c.lede, ledeText = "text-[15px] leading-relaxed text-muted";

  return (
    <section className="mx-auto flex w-full max-w-[420px] flex-col gap-2 py-0.5 md:gap-4 md:py-6">
      <header className="flex flex-col gap-1 md:gap-2.5">
        <h1 className="text-balance text-[24px] [@media(max-height:700px)]:text-[22px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[40px]">{c.title}</h1>
        {betTitle ? <BetLine title={betTitle} lede={/^\/m\/kalshi(?::|%3A)/i.test(next) ? KALSHI_BET_LEDE : undefined} /> : wall ? <p data-testid="signup-wall" className="text-[15px] font-medium text-soft">{wall}</p>
          : paid ? <p data-testid="login-paid" className="text-[15px] font-medium text-soft">{PAID_LINE}</p>
          : ended ? <p data-testid="login-ended" className="text-[15px] font-medium text-soft">{ENDED_LINE}</p> : null}
      </header>
      {/* Under the heading on a desktop, last on a phone (above the form it pushed the submit button behind the tab bar). Each screen's own copy, in
          its place in the page (Dec 28): it was one element moved down by the styles, so a slow phone, which draws a page as it arrives, showed it
          under the heading and then threw it 200 px down when the form came. The other copy is not shown nor read aloud. */}
      <p data-testid="auth-lede" className={`${ledeText} hidden md:-mt-2 md:block`}>{lede}</p>
      {authEnabled() ? (
        <>
          <LoginForm mode={mode} next={next} error={sp.error ? ERRORS[sp.error] ?? ERRORS.unavailable : undefined} termsAsked={sp.error === "terms"} startTab={sp.error === "link" ? "link" : undefined} />
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
            {c.other.q}{" "}
            <Link href={other} className="inline-flex min-h-11 min-w-11 items-center font-medium text-accent-hover underline-offset-4 hover:underline">{c.other.label}<LinkPending late /></Link>
          </p>
        </>
      ) : (
        <p className="rounded-card border border-border bg-surface p-5 text-sm leading-relaxed text-soft">
          {accountsOffNote()}{" "}
          <Link href="/" className="text-accent-hover underline-offset-4 hover:underline">Go to Today</Link>
        </p>
      )}
      {/* not on a phone when the page names a bet: that line is the lede */}
      {!betTitle && <p data-testid="auth-lede-phone" className={`${ledeText} md:hidden`}>{lede}</p>}
    </section>
  );
}
