"use client";
// Tier cards with a monthly/annual toggle (docs/01 § Tiers). Prices come from config/site.json prices_usd (owner, Nov 18:
// Pro $11.99/mo or $119.99/yr, Premium $19.99/mo or $199.99/yr (yearly = 2 months free, Marc + Q Nov 20); 7-day trial on both). In demo mode every button opens Best bets, since everything is already unlocked.
// Paid mode: Start trial → /api/stripe/checkout (sign in first); "Coming soon" until Stripe is configured.
// T-291 #12: the server passes what it knows (`ctx`: billing, accounts, signed in, plan), so the first HTML has the
// right button; /api/me takes over once it answers. Before T-291 the buttons read "Coming soon" until /api/me came back.
import { rememberPaidReturn } from "@/lib/pricing/paid-return";
import Link from "next/link";
// Inside each plan button (Dec 27): on a slow connection "Start trial" showed nothing for 5 s while the next page loaded. With this the
// next page's shape is up 150 ms after the tap; a page that is already there never shows it.
import { LinkPending } from "@/components/shell/LinkPending";
import dynamic from "next/dynamic";

const PlansSticky = dynamic(() => import("./PlansSticky").then((m) => m.PlansSticky), { ssr: false });
import { useEffect, useRef, useState, type ReactNode, useSyncExternalStore } from "react";
import type { Tier } from "@/lib/entitlements";
import { noSubscription, otherPlanAction } from "@/lib/billing/plan-action";
import { useMe } from "@/lib/me";
import { yearlySavings } from "@/lib/billing/plans";
import { track } from "@/lib/telemetry";
import { usd } from "@/lib/format";
import { SITE } from "@/lib/site";
import { fetchEnds } from "@/lib/fetchEnds";

/** Names and prices only: each card's list is rendered on the server (./plan-copy.tsx planBodies) and passed in, so the plan copy
 *  never ships in this client chunk, which the landing (`/`) also loads (its JS budget). */
export const TIERS = [
  { id: "free", name: "Free", monthly: 0, yearly: 0 },
  { id: "pro", name: "Pro", monthly: SITE.prices.pro_monthly, yearly: SITE.prices.pro_yearly },
  { id: "premium", name: "Premium", monthly: SITE.prices.premium_monthly, yearly: SITE.prices.premium_yearly },
] as const;

/** Yearly savings from the prices (T-291 #15): per plan on its card, the largest on the toggle as "up to". */
const SAVE = yearlySavings(SITE.prices);
const savePct = (id: string) => (id === "pro" ? SAVE.pro : id === "premium" ? SAVE.premium : 0);

/** What the plan buttons need to know; the server's answer first, then /api/me's. */
export interface PlanCtx { demo: boolean; auth: boolean; billing: boolean; signedIn: boolean; tier: Tier;
  /** the account already had its free trial: checkout charges at once, so no button or line offers a trial */
  trialed?: boolean;
  /** on a paid plan with no Stripe subscription behind it: a gifted plan (the invite reward, a comp) or an admin account. There is no
   *  billing account for "Switch to …" to open (Dec 25: it answered "No billing account yet"). Same sign the Account page goes by. */
  noSub?: boolean;
  /** how the member's own plan is billed, where the server knows (a Stripe subscription; not a gifted plan). Jan 2: a member who pays
   *  monthly opened Pricing on Yearly and read "Your plan" under $119.99/yr, and again under $11.99/mo: both periods claimed to be theirs. */
  interval?: "month" | "year" | null }

function useCtx(initial: PlanCtx): PlanCtx {
  const me = useMe();
  return me ? { demo: me.demo, auth: me.auth, billing: me.billing, signedIn: !!me.user, tier: me.tier, trialed: !!me.trialed, noSub: noSubscription(me),
    interval: me.user && me.tier === initial.tier ? initial.interval : null /* /api/me does not carry it: the server's answer stands while the plan is the same */ } : initial;
}

/** `delay`: the Free plan delay in minutes, from site settings (free_delay_min). `ctx`: lib/billing/planCtx.ts. */
/** #32 (Nov 20): "Start trial" while signed out goes through sign-up and comes back to /pricing?start=<plan>_<period>,
 *  which picks that period and opens that plan's checkout, instead of a generic free sign-up that forgot the plan. */
const START = /^(pro|premium)_(monthly|yearly)$/;
function startParam(): { id: string; annual: boolean } | null {
  if (typeof window === "undefined") return null;
  const m = START.exec(new URLSearchParams(window.location.search).get("start") ?? "");
  return m ? { id: m[1]!, annual: m[2] === "yearly" } : null;
}

/** Back from Stripe's payment page by its own "Back" link (the checkout's cancel address, /pricing?left=<plan>_<period>): the plan that
 *  was being bought, read once and taken out of the address, so a refresh or a shared link says nothing of it. */
export function leftParam(): { id: "pro" | "premium"; annual: boolean } | null {
  if (typeof window === "undefined") return null;
  try {
    const u = new URL(window.location.href);
    const raw = u.searchParams.get("left");
    if (raw === null) return null;
    u.searchParams.delete("left");
    window.history.replaceState(null, "", u.pathname + u.search + u.hash);
    const m = START.exec(raw);
    return m ? { id: m[1] as "pro" | "premium", annual: m[2] === "yearly" } : null;
  } catch { return null; }
}
/** Under the plan whose checkout was left. Nothing is charged until Stripe's page is completed. */
export const LEFT_NOTE = "Checkout wasn't finished, so nothing was charged.";

/** The period the visitor picked, for this tab (Dec 24): choose Monthly, open sign-up or Stripe, come back, and the page had gone back to
 *  Yearly, so the price in front of them changed. sessionStorage: it ends with the tab, and a fresh visit still opens on Yearly. */
const PERIOD_KEY = "kismet:pricing-period";
export function keptPeriod(): boolean | null {
  try { const v = sessionStorage.getItem(PERIOD_KEY); return v === "monthly" ? false : v === "yearly" ? true : null; } catch { return null; }
}
function keepPeriod(annual: boolean) { try { sessionStorage.setItem(PERIOD_KEY, annual ? "yearly" : "monthly"); } catch { /* storage off: the toggle still works */ } }

/** The plan in the address (?start=) is used once (Dec 25). It stayed there, so Back from Stripe's payment page loaded this page again,
 *  which opened a new checkout and threw the visitor forward again: every Back, until the hourly limit. Taken out of the address the
 *  moment it is used, Back lands on Pricing as they left it, on the period they had picked. */
export function usedStart(annual: boolean) {
  keepPeriod(annual);
  try {
    const u = new URL(window.location.href);
    if (!u.searchParams.has("start")) return;
    u.searchParams.delete("start");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  } catch { /* the checkout still opens */ }
}

/** Under a paid card's "Start trial": the length, and that leaving is free. "New here?": the trial is once per account (checkout gives
 *  none to an account that had one), so the line promises it to nobody who already used theirs. */
export const TRIAL_NOTE = "New here? Your first 7 days are free. Cancel anytime.";
/** The same line under a plan's own button, where the price is known: it also says what comes after the 7 days. "Start trial" stood
 *  over "Your first 7 days are free. Cancel anytime." and nothing beside it said what the card is charged then; the amount was only at
 *  the top of the card, as a price, not as what happens on day 8 (walk-through, Jan 1). The bar at the bottom already said "Then …". */
export const trialNoteThen = (then: string) => TRIAL_NOTE.replace(" are free. ", ` are free, then ${then}. `);
/** The paid buttons read "Start trial": billing is on, and the visitor is signed out or on Free. */
export const trialOffered = (ctx: PlanCtx) => !ctx.demo && ctx.billing && (!ctx.signedIn || ctx.tier === "free") && !(ctx.signedIn && ctx.trialed);

/** Cards in the mockup's order: Pro first (highlighted), then Premium, then Free. */
const ORDER = ["pro", "premium", "free"] as const;
/** "2 months free": whole months the yearly price saves against 12 monthly payments, from config/site.json (Pro, the plan we lead with). */
/** Where a tap on "Monthly" goes before this page's scripts have arrived: a mark in the address, nothing else. */
export const EARLY_MONTHLY = "monthly";
/** The period as last chosen, known the instant it is chosen (Jan 2). A plan button reads this and not only what it was last drawn with:
 *  on a slow phone "Monthly" and then "Start trial" tapped before the code had started sent a signed-in member to the YEARLY checkout
 *  ($119.99) while the screen went on to say Monthly and "$11.99 a month". The kept tap on the button was made again before the page
 *  had drawn the Monthly tap, so the button still held "yearly". null until something chooses: then the button's own value stands. */
let periodNow: boolean | null = null;
/** "Monthly" was tapped before the code started and that tap has not been taken out of the address yet: the choice is monthly. */
const earlyMonthlyWaiting = () => typeof window !== "undefined" && window.location.hash === `#${EARLY_MONTHLY}`;
/** Yearly or monthly, for a checkout started now. */
export const yearlyNow = (drawn: boolean): boolean => (earlyMonthlyWaiting() ? false : periodNow ?? drawn);
export const MONTHS_FREE = Math.round((SITE.prices.pro_monthly * 12 - SITE.prices.pro_yearly) / SITE.prices.pro_monthly);
export const DISCLAIMER_LINE = "Market analytics, not financial advice. Based on past results. 18+.";
export const money2 = (x: number) => usd(Math.round(x * 100) / 100);

/** `bodies`: each card's list, rendered on the server (planBodies in ./plan-copy.tsx). */
export function Plans({ ctx: initial, sticky = false, bodies }: { ctx: PlanCtx; sticky?: boolean; bodies: Record<string, ReactNode> }) {
  // UI v2 (docs/design/ui-v2/Plans): yearly is pre-selected. Not for a member who pays monthly: the page opens on their own plan.
  const [annual, setAnnual] = useState(() => !(hasPaidPlan(initial) && initial.interval === "month"));
  const [resume, setResume] = useState<string | null>(null);
  const [left, setLeft] = useState<string | null>(null);   // the plan whose checkout was just left (leftParam)
  const [chosen, setChosen] = useState<"pro" | "premium">("pro");   // the plan the sticky button buys; tapping a paid card picks it
  useEffect(() => {   // the page is prerendered (T-295): read the query once in the browser
    // A checkout can already be opening when this runs (Jan 2, review): the kept tap on "Start trial" is made again as soon as the button
    // works, which can be an instant before this. What it is buying stands: wiping it here left the page on Yearly, "Opening checkout…"
    // under the yearly price, while the monthly checkout opened.
    const buying = opening ? periodNow : null;
    rememberPaidReturn();   // the page Pricing was opened from: after paying, the payment card's button goes back to it
    if (buying !== null) { setAnnual(buying); keepPeriod(buying); }
    else {
      periodNow = null;   // a fresh page: nothing chosen on an earlier visit in this tab is carried in (what was kept for the tab is read below)
      const st = startParam();
      const gone = st ? null : leftParam();
      if (gone) { periodNow = gone.annual; setAnnual(gone.annual); keepPeriod(gone.annual); setChosen(gone.id); setLeft(gone.id); }
      else if (st) { periodNow = st.annual; setAnnual(st.annual); setResume(st.id); if (st.id === "pro" || st.id === "premium") setChosen(st.id); }
      else { const kept = keptPeriod(); if (kept !== null) { periodNow = kept; setAnnual(kept); } }
    }
    // "Monthly" tapped before these scripts arrived (see the switch, below): the tap is in the address. It is taken out of it and done.
    // Also whenever the mark appears later: a tap can land in the instant after this has run and before the switch answers taps itself.
    const take = () => {
      if (window.location.hash !== `#${EARLY_MONTHLY}`) return;
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      // a checkout is opening: the period stays as it is being bought (the switch is locked too). When that checkout was itself started
      // with this early tap still waiting, monthly is what is being bought (yearlyNow), and the page shows it.
      if (opening && periodNow !== false) return;
      periodNow = false; setAnnual(false); keepPeriod(false);
    };
    take();
    setStarted(true);
    window.addEventListener("hashchange", take);
    return () => { window.removeEventListener("hashchange", take); periodNow = null; };
  }, []);
  // Only what makes "Monthly" look tapped before the scripts (the mark the address points at) goes once they are here: a browser keeps an
  // address's mark as "pointed at" after the address is tidied, and the switch would stay dimmed. The control itself is never replaced.
  const [started, setStarted] = useState(false);
  // On a weak signal this page is on screen about five seconds before its scripts, and the switch is the first thing on it. A tap on
  // "Monthly" in that gap did nothing, then or later: the prices stayed yearly, with nothing to say the tap was lost (Dec 26). "Monthly" is
  // a link to a mark in the address (no page load): before the scripts it dims at once and the prices switch when they arrive; after them
  // the tap is answered here and the address is left alone. One and the same control throughout, so no tap falls between two.
  // Said aloud when the period is switched (Dec 28, accessibility review): every price on the page changed and a screen reader heard
  // only "Monthly, selected". Empty until someone switches, so opening the page reads nothing extra.
  const [said, setSaid] = useState("");
  // While a checkout is opening the period stays as it was bought (Jan 2): the plan buttons were off, but this switch was not. Tapped
  // then, the card read "$11.99/mo … Opening checkout…" while the yearly plan was on its way: the screen and the purchase disagreed.
  const periodLocked = useSyncExternalStore(subOpening, () => opening, () => false);
  const pickPeriod = (a: boolean) => {
    if (opening) return;
    periodNow = a; setAnnual(a); keepPeriod(a);
    const price = (id: "pro" | "premium") => { const t = TIERS.find((x) => x.id === id)!; return a ? `${usd(t.yearly)} a year` : `${usd(t.monthly)} a month`; };
    setSaid(`${a ? "Yearly" : "Monthly"} prices: Pro ${price("pro")}, Premium ${price("premium")}.`);
  };
  const ctx = useCtx(initial);
  const demo = ctx.demo;
  const cards = useRef<HTMLDivElement>(null);
  // No bottom padding for the sticky bar (it was pb-40: a 160 px hole before "Compare plans" on a phone, Dec 24): the page goes on below
  // the cards, so the last card always scrolls clear of the bar.
  return (
    <div data-period={annual ? "yearly" : "monthly"} className="flex flex-col gap-3.5">{/* data-period: the Compare plans table's prices follow it (app/pricing/page.tsx) */}
      <div role="radiogroup" aria-label="Billing period" aria-disabled={periodLocked || undefined} data-locked={periodLocked || undefined}
        /* arrow keys move between the two, as in any group of radio buttons (Dec 27: they did nothing; with two choices every arrow is "the other one").
           And, as in any such group, Tab stops once, on the chosen one (Jan 1: it stopped on both). Before the scripts are here there are
           no arrow keys, so both stay reachable. */
        onKeyDown={(e) => {
          if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          if (opening) return;   // locked: the focus stays on the period that is being bought
          const to = !annual;
          pickPeriod(to);
          e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[to ? 1 : 0]?.focus();
        }}
        className={`grid max-w-md grid-cols-2 rounded-button border border-border bg-surface p-1 text-sm ${periodLocked ? "cursor-progress opacity-60" : ""}`}>
        {!started && <span id={EARLY_MONTHLY} hidden className="peer" />}{/* hidden: nothing to see, read out or scroll to */}
        {[false, true].map((a) => !a ? (
          <a key={String(a)} role="radio" aria-checked={!annual} aria-disabled={periodLocked || undefined} tabIndex={started && annual ? -1 : 0} href={`#${EARLY_MONTHLY}`} data-testid="period-monthly"
            onClick={(e) => { e.preventDefault(); pickPeriod(false); }}
            onKeyDown={(e) => { if (e.key === " ") { e.preventDefault(); pickPeriod(false); } }}   // a button answers Space; a link does not by itself
            /* Chosen at once, by the same rule as the prices (review): a browser too old for that rule changes no price before the code,
               and there the switch keeps the dimmed "on its way" look it had, never "Monthly chosen" over yearly prices. */
            className={`flex min-h-11 items-center justify-center rounded-[10px] peer-target:cursor-progress peer-target:opacity-60 [html:has(#monthly:target)_&]:cursor-pointer [html:has(#monthly:target)_&]:bg-accent [html:has(#monthly:target)_&]:font-bold [html:has(#monthly:target)_&]:text-on-accent [html:has(#monthly:target)_&]:opacity-100 ${!annual ? "bg-accent font-bold text-on-accent" : "font-semibold text-muted hover:text-text"}`}>
            Monthly
          </a>
        ) : (
          <button key={String(a)} type="button" role="radio" aria-checked={annual === a} aria-disabled={periodLocked || undefined} tabIndex={started && annual !== a ? -1 : 0} onClick={() => pickPeriod(a)}
            className={`min-h-11 rounded-[10px] [html:has(#monthly:target)_&]:bg-transparent [html:has(#monthly:target)_&]:font-semibold [html:has(#monthly:target)_&]:text-muted ${annual === a ? "bg-accent font-bold text-on-accent" : "font-semibold text-muted hover:text-text"}`}>
            {a ? <>Yearly{MONTHS_FREE > 0 && <> · {MONTHS_FREE} months free</>}</> : "Monthly"}
          </button>
        ))}
      </div>
      <p role="status" data-testid="period-said" className="sr-only">{said}</p>
      {/* Three columns from 1024 px (Dec 27), where the phone layout ends. At 768 px each card was about 225 px wide: "Premium" and
          "$199.99/yr" did not fit on one line and the "/yr" was cut off at the card's edge. */}
      <div ref={cards} className="mt-1.5 grid gap-3.5 lg:grid-cols-3">
        {ORDER.map((id) => {
          const p = TIERS.find((x) => x.id === id)!;
          const featured = p.id === "pro";
          const paid = p.id !== "free";
          const perMonth = annual ? p.yearly / 12 : p.monthly;
          const twin = !started && annual;   // the server's page and the first moments: yearly drawn, monthly beside it for the early tap
          return (
            <section key={p.id} aria-labelledby={`plan-${p.id}`} data-chosen={paid && chosen === p.id ? "true" : undefined}
              onClick={paid ? () => setChosen(p.id as "pro" | "premium") : undefined}
              className={`relative flex flex-col gap-3 rounded-[20px] bg-surface p-[18px] ${featured ? "border-2 border-accent" : "border border-border"} ${paid && chosen === p.id && !featured ? "border-accent" : ""}`}>
              {featured && <span className="absolute right-4 top-0 -translate-y-1/2 rounded-full bg-accent px-2.5 py-1 text-[11px] font-extrabold tracking-[0.06em] text-on-accent">MOST POPULAR</span>}
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <h2 id={`plan-${p.id}`} className="font-heading text-xl font-extrabold">{p.name}</h2>
                {/* key (here and on the line below): on a page the browser translated, React cannot change these words in place; a key makes
                    it swap the whole element, so Monthly never keeps showing the yearly price (components/shell/translateGuard.ts) */}
                {/* "Monthly" tapped before the code is running (Jan 2): the switch only dimmed, and the prices stayed yearly until the code
                    arrived, three seconds on a slow phone. Until then both prices are in the page and the mark in the address picks one
                    (as the button and the line under it already do), so the tap is answered at once. "#monthly" is EARLY_MONTHLY. */}
                <span key={annual ? "yearly" : "monthly"} className={twin && paid ? "[html:has(#monthly:target)_&]:hidden" : undefined}>{/* paid only (review): Free has no monthly twin, and its "$0" vanished */}
                  <span className="font-heading text-2xl font-extrabold" data-testid={`price-period-${p.id}`}>{paid ? usd(annual ? p.yearly : p.monthly) : usd(0)}</span>
                  <span className="text-[13px] text-muted">{paid ? (annual ? "/yr" : "/mo") : ""}</span>
                </span>
                {twin && paid && <span data-testid={`price-period-${p.id}-early-monthly`} className="hidden [html:has(#monthly:target)_&]:inline">
                  <span className="font-heading text-2xl font-extrabold">{usd(p.monthly)}</span>
                  <span className="text-[13px] text-muted">/mo</span>
                </span>}
              </div>
              {twin && paid && <p className="-mt-2 hidden text-[13px] text-muted [html:has(#monthly:target)_&]:block">{money2(p.monthly)} a month</p>}
              <p key={annual ? "yearly" : "monthly"} className={`-mt-2 text-[13px] text-muted ${twin && paid ? "[html:has(#monthly:target)_&]:hidden" : ""}`}>
                {!paid ? <>Free forever · <span data-testid="price-free">{usd(0)}</span> a month</>
                  : annual ? <>{usd(p.yearly)} billed yearly · that&apos;s <span data-testid={`price-${p.id}`}>{money2(perMonth)}</span>/mo{savePct(p.id) > 0 && <span data-testid={`save-${p.id}`}> · save {savePct(p.id)}%</span>}</>
                  : <><span data-testid={`price-${p.id}`}>{money2(perMonth)}</span> a month</>}
              </p>
              {bodies[p.id]}
              <div data-plan-button={p.id} onClick={(e) => e.stopPropagation()}>
                <PlanButton resume={resume === p.id} left={left === p.id} id={p.id} annual={annual} ctx={ctx} featured={featured} early={!started} />
              </div>
              {/* Yearly is the view the page opens on, and it never said how long the trial is: "Start trial" with no length (Dec 23).
                  Under the button on both periods, only where the button starts a trial (not demo, Coming soon, or a paying user's Switch). */}
              {paid && trialOffered(ctx) && <p data-testid={`trial-note-${p.id}`} className="-mt-1 text-center text-xs leading-normal text-faint">{
                // "Monthly" tapped before the code starts is only a mark in the address; the button beside this line already follows it
                // (its monthly twin, below), and this line went on saying "then $119.99 a year" over a button that starts the monthly
                // plan (Jan 2). Until the code is here both lines are in the page and the mark picks one. "#monthly" is EARLY_MONTHLY.
                !started && annual
                  ? <><span className="[html:has(#monthly:target)_&]:hidden">{trialNoteThen(`${usd(p.yearly)} a year`)}</span><span data-testid={`trial-note-${p.id}-early-monthly`} className="hidden [html:has(#monthly:target)_&]:inline">{trialNoteThen(`${usd(p.monthly)} a month`)}</span></>
                  : trialNoteThen(annual ? `${usd(p.yearly)} a year` : `${usd(p.monthly)} a month`)}</p>}
            </section>
          );
        })}
      </div>
      {demo && <p className="text-xs text-muted">Demo: every feature is unlocked. No account or card needed.</p>}
      {/* The phone-first call to action (/pricing only), in its own chunk so the landing never loads it */}
      {sticky && <PlansSticky cards={cards} chosen={chosen} annual={annual} ctx={ctx} />}
    </div>
  );
}

/** How long "Opening checkout…" may stay once the browser has been told to go to Stripe. */
export const LEAVING_MS = 10_000;
export const SIGN_IN_ENDED = "Your sign-in ended. Log in again, then choose your plan.";
/** Where a plan button goes when the sign-in ended under it: Log in, then back to Pricing with the plan chosen (null: just Pricing). */
export const signInAgainHref = (price: string | null): string => `/login?next=${encodeURIComponent(price ? `/pricing?start=${price}` : "/pricing")}`;

/** Signed in on Pro or Premium (never in demo mode, where every button opens the list). */
export const hasPaidPlan = (ctx: PlanCtx) => !ctx.demo && ctx.signedIn && ctx.tier !== "free";
/** The button on the member's own plan: "Your plan" on the period they pay by (or when that is not known), and how it is billed on the other. */
export const yourPlanText = (interval: PlanCtx["interval"], annual: boolean) =>
  !interval || (interval === "year") === annual ? "Your plan" : `Your plan · billed ${interval === "year" ? "yearly" : "monthly"}`;
/** The member already has this plan, or a bigger one: its button buys nothing ("Your plan", "Included in your plan"). */
export const alreadyHas = (ctx: PlanCtx, id: "pro" | "premium") => hasPaidPlan(ctx) && (ctx.tier === id || ctx.tier === "premium");

/** One checkout at a time, across every plan button on the page (Dec 28, interruption review). Each button locked only itself: on a
 *  slow connection, "Start trial" on Pro and then on Premium sent two requests, and with Stripe both payment pages would open, the last
 *  one winning. While one is opening, the others are off too. */
let opening = false;
const openingSubs = new Set<() => void>();
let openings = 0;   // how many checkouts have been started on this page: a late timer from an earlier one must not free a later one's lock
const setOpening = (on: boolean) => { if (on) openings++; if (opening !== on) { opening = on; openingSubs.forEach((f) => f()); } };
/** For tests: as if the page had just loaded. */
export const forgetOpening = () => setOpening(false);
const subOpening = (f: () => void) => { openingSubs.add(f); return () => { openingSubs.delete(f); }; };

/** The page is fully loaded, or `ms` have passed. An address opened by a page still loading, with nobody's tap behind it, takes that page's place in the
 *  browser's history: checkout opened by itself after the email link, and Back from the payment page left Kismet instead of landing on Pricing (Dec 28). */
export const pageLoaded = (ms = 4_000): Promise<void> => new Promise((done) => {
  if (document.readyState === "complete") return void setTimeout(done, 0);
  const go = () => { clearTimeout(cap); window.removeEventListener("load", go); setTimeout(done, 0); };   // the next step: "load" must have been handled in full
  const cap = setTimeout(go, ms);
  window.addEventListener("load", go);
});

/** Under the plan someone chose with "Start trial" before logging in to an account that has had its trial. */
export const trialUsedNote = (name: string) => `This account has already had its free trial, so checkout didn't open by itself. ${name} starts as a paid plan today.`;

/** Under a plan button tapped with no connection. Nothing opened, so nothing was charged: it only says what to do. */
export const CHECKOUT_OFFLINE = "You're offline, so checkout didn't open. Check your connection, then tap again.";
/** The same for a member changing plan: that button opens the billing page, not a checkout (review). */
export const BILLING_OFFLINE = "You're offline, so that didn't open. Check your connection, then tap again.";
/** …and once the connection is back (review): the line used to vanish at the very moment it could be acted on, leaving no trace of the
 *  failed try (worst after sign-up, which had promised "checkout opens next"). It says the one thing left to do. */
export const BACK_ONLINE = "You're back online. Tap again.";

export function PlanButton({ id, annual, ctx, featured, resume = false, left = false, bar = false, label, early = false }: { id: string; annual: boolean; ctx: PlanCtx; featured: boolean; resume?: boolean; /** this plan's checkout was just left: says so under the button */ left?: boolean; bar?: boolean; label?: string; /** the page's scripts have not taken over yet */ early?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [accountHref, setAccountHref] = useState<string | null>(null);
  const [loginHref, setLoginHref] = useState<string | null>(null);
  const resumed = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  // Not for an account that has had its trial (Jan 1). Signed out, the button can only say "Start trial"; once they log in we know the
  // trial is used, and checkout opened by itself would be a payment today, on the strength of a tap that said "trial". They land on
  // Pricing, where the button now says "Get Pro", and the choice is theirs. The plan in the address is still taken out (below).
  const back = resume && !ctx.demo && ctx.billing && ctx.signedIn && ctx.tier === "free";
  const ready = back && !ctx.trialed;
  // …and it says so (Jan 1). The sign-up page had just promised "Checkout for your Pro trial opens next"; after logging in, Pricing
  // sat there with nothing opening and not a word, which looks broken. One line under the plan they chose.
  const [trialUsed, setTrialUsed] = useState(false);
  useEffect(() => {
    if (back && !ready) { usedStart(annual); setTrialUsed(true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back, ready]);
  // A member with a plan who logged in on the way (Jan 1): nothing opens, rightly (the button is theirs to press: "Switch to…"), but
  // the plan stayed in the address. Months later, the plan ended, a reload or a restored tab on that address was "back from sign-up
  // with this plan chosen": checkout opened with nobody having asked. The mark is used up here too.
  const member = resume && !ctx.demo && ctx.billing && ctx.signedIn && ctx.tier !== "free";
  useEffect(() => {
    if (member) usedStart(annual);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member]);
  useEffect(() => {   // #32: back from sign-up with this plan chosen: open its checkout once
    if (!ready || resumed.current) return;
    resumed.current = true;
    usedStart(annual);
    // The plan that is opening comes into view (Jan 2). Sign-up had just said "Checkout for your Premium trial opens next"; back here the
    // page sat at its top, Pro's button dimmed and not a word: "Opening checkout…", and "Couldn't start checkout" if it failed, were on
    // Premium's card a screen and a half down. The same rule as the "nothing was charged" line below: once, and never under a finger.
    const el = box.current;
    if (el && window.scrollY === 0) {
      const r = el.getBoundingClientRect();
      const bars = window.innerWidth < 768 ? 170 : 0;   // the phone's tab bar and the Pricing bar lie over the bottom of the page; a wide screen has neither
      if (r.top < 80 || r.bottom > window.innerHeight - bars) el.scrollIntoView?.({ block: "center" });
    }
    void start(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  // Back from a checkout that was left: the line that says nothing was charged is under that plan's button. For Premium that is a
  // screen and a half down, so the page opened at its top looking as if nothing had been said (walk-through, Jan 1). The plan's button
  // and the line come into view, once; a line already on screen moves nothing.
  const leftNote = useRef<HTMLParagraphElement>(null);
  const leftSeen = useRef(false);
  useEffect(() => {   // after every render: the line is there only once the plan, the period and the account are known
    const el = leftNote.current;
    if (!el || leftSeen.current) return;
    leftSeen.current = true;
    // On a slow phone the page is readable seconds before its scripts arrive. Someone already scrolling it is left where they are
    // (review, Jan 1).
    if (window.scrollY > 0) return;
    const r = el.getBoundingClientRect();
    const BARS = 170;   // the phone's tab bar and the Pricing bar lie over the bottom of the page
    if (r.top < 80 || r.bottom > window.innerHeight - BARS) el.scrollIntoView?.({ block: "center" });   // (optional call: not every test browser has it)
  });
  // Back from Stripe: a phone brings this page back as it was left, with the button still off (Dec 24)
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) { setBusy(false); setOpening(false); mine.current = false; } };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const [error, setError] = useState("");
  // The line belongs to the period it was tried on (Jan 2): "Couldn't start checkout. Try again." stayed under the button after the
  // switch to Yearly, next to a price that had never been tried. Switching the period takes it away, with its links.
  const [triedOn, setTriedOn] = useState(annual);
  if (triedOn !== annual) { setTriedOn(annual); setError(""); setAccountHref(null); setLoginHref(null); }
  useEffect(() => {
    const online = () => setError((e) => (e === CHECKOUT_OFFLINE || e === BILLING_OFFLINE ? BACK_ONLINE : e));
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);
  const anyOpening = useSyncExternalStore(subOpening, () => opening, () => false);
  // Another plan's checkout is opening (Jan 2): "Couldn't start checkout. Try again." stayed under the plan tried first, beside the
  // other one's "Opening checkout…", and if that failed too both cards carried the line. The attempt it spoke of is over.
  useEffect(() => {
    if (anyOpening && !mine.current) { setError(""); setAccountHref(null); setLoginHref(null); }
  }, [anyOpening]);
  // The lock is not let go when this button leaves the page (Dec 28, code review): the sticky bar's button goes away as the page is
  // scrolled, and that freed every other button while its checkout was still opening. It ends with the request failing, with coming
  // Back to the page, or with the page itself going (checkout opening is a full page load).
  const mine = useRef(false);
  const cls = `flex ${bar ? "min-h-[52px] text-base font-bold" : "min-h-11 font-semibold"} w-full items-center justify-center rounded-button px-4 disabled:cursor-not-allowed disabled:opacity-60 ${featured ? "bg-accent text-on-accent hover:bg-accent-hover" : "border border-border bg-muted-bg hover:border-accent-border"}`;
  const tid = (t: string) => (bar ? undefined : t);   // the sticky copy carries no testids (one button per test id)
  // P9: a signed-in Free user saw "Start free" on the plan they already have. T-291 #14: everyone else signs up.
  // Dec 27: a paying member saw "Start free" on the Free card: a link to sign-up, for someone signed in and on a bigger plan. What Free
  // has is part of their plan, and the card says so, as the Pro card does for a Premium member.
  if (id === "free") return ctx.signedIn && ctx.tier === "free"
    ? <Link href="/account" className={cls}>Your plan<LinkPending late /></Link>
    : hasPaidPlan(ctx)
      ? <Link href="/account" className={cls} data-testid={tid("included-free")}>Included in your plan<LinkPending late /></Link>
      : <Link href="/signup" className={cls} data-testid="start-free">Start free<LinkPending late /></Link>;
  if (ctx.demo) return <Link href="/" className={cls}>{label ?? "Start trial"}<LinkPending late /></Link>;
  if (!ctx.billing) return <button type="button" disabled className={cls}>Coming soon</button>;
  if (!ctx.signedIn) {
    const back = `/pricing?start=${id}_${annual ? "yearly" : "monthly"}`;
    const link = <Link href={`/signup?next=${encodeURIComponent(back)}`} className={cls} data-testid={tid(`start-trial-${id}`)}>{label ?? "Start trial"}<LinkPending late /></Link>;
    // Before this page's scripts are here, "Monthly" is only a mark in the address (#monthly, see the switch), and this link still said
    // yearly: Monthly, then Start trial, tapped in those seconds on a slow phone went on to sign-up and checkout for the YEARLY plan
    // (Dec 28). Until the scripts take over there are two links, and the mark in the address decides which one is there to tap.
    // "#monthly" below is EARLY_MONTHLY, written out because the styles are read from this file as text.
    if (!early || !annual) return link;
    return (
      <>
        <span className="contents [html:has(#monthly:target)_&]:hidden">{link}</span>
        <span className="hidden [html:has(#monthly:target)_&]:contents">
          <Link href={`/signup?next=${encodeURIComponent(`/pricing?start=${id}_monthly`)}`} prefetch={false} className={cls} data-testid={tid(`start-trial-${id}-early-monthly`)}>{label ?? "Start trial"}</Link>
        </span>
      </>
    );
  }
  // On the other period's price the button says how theirs is billed, so "$119.99/yr · Your plan" is never read by someone paying monthly.
  if (ctx.tier === id) return <Link href="/account" className={cls} data-testid={tid(`your-plan-${id}`)}>{yourPlanText(ctx.interval, annual)}<LinkPending late /></Link>;
  const tier = ctx.tier;
  const act = tier === "free" ? "checkout" : otherPlanAction(id, tier, !!ctx.noSub);
  if (act === "included") return <Link href="/account" className={cls} data-testid={tid(`included-${id}`)}>Included in your plan<LinkPending late /></Link>;
  const name = id === "pro" ? "Pro" : "Premium";

  /** The browser has been told to go to Stripe. Back from there is handled above ("pageshow"), but not every way back is that one
   *  (Jan 1): added to a phone's home screen, Stripe opens in a sheet over the app, and closing it brings this page back with no such
   *  event: "Opening checkout…" stayed, with every plan button off, until a reload. The page coming back into view ends it, and so do
   *  10 seconds whatever happened (Stop pressed while Stripe loaded), as on Account's "Manage billing". */
  function leaving() {
    const nth = openings;
    const free = () => { stop(); if (openings !== nth) return; setBusy(false); setOpening(false); mine.current = false; };   // another checkout was started since (back from Stripe, another plan tapped): its lock is its own
    const seen = () => { if (document.visibilityState === "visible") free(); };
    const t = setTimeout(free, LEAVING_MS);
    const stop = () => { clearTimeout(t); document.removeEventListener("visibilitychange", seen); };
    document.addEventListener("visibilitychange", seen);
  }

  /** `resumed`: opened by the page itself on the way back from signing in, not by a tap. */
  async function start(resumed = false) {
    if (opening) return;   // another plan's checkout is already opening
    const yearly = yearlyNow(annual);   // the period as chosen by now, which can be ahead of what this button was drawn with
    if (yearly !== annual) periodNow = yearly;   // ahead of what is drawn: the page follows (take, and the page's first step). Otherwise nothing is kept
    const from = window.location.pathname;
    setOpening(true); mine.current = true;
    setBusy(true);
    setError(""); setAccountHref(null); setLoginHref(null);
    if (tier === "free") track("checkout_started");
    // Already paying: plan changes go through the Stripe portal, never a second subscription.
    const res = await (act === "checkout"
      ? fetchEnds("/api/stripe/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: `${id}_${yearly ? "yearly" : "monthly"}` }),
      })
      : fetchEnds("/api/stripe/portal", { method: "POST" })).catch(() => null);
    const body = await res?.json().catch(() => null);
    if (res?.ok && body?.url) {
      if (resumed) await pageLoaded();
      // They gave up waiting and went to another page (a slow connection; Jan 1): up to 25 seconds later the answer came and threw
      // them to Stripe from wherever they were. The page the tap was made on is the only one it may leave.
      if (window.location.pathname !== from) { setOpening(false); mine.current = false; return; }
      leaving();
      return window.location.assign(body.url);
    }
    // The sign-in ended while this page was open (signed out in another tab, or the session ran out). The button answered "Sign in to use
    // this." and stayed where it was: a dead end on the one button that takes payment (Dec 25). Now it goes to Log in and comes back to this
    // plan, the way a signed-out visitor's button does. Not when the page opened checkout by itself on the way back from signing in:
    // sending that back to Log in could go round in a circle, so it says what to do instead.
    // the same for "your sign-in ended" (Jan 1, review): it sent them to Log in from the page they had gone to
    if (res?.status === 401 && !resumed && window.location.pathname !== from) { setOpening(false); mine.current = false; return; }
    if (res?.status === 401 && !resumed) return window.location.assign(signInAgainHref(act === "checkout" ? `${id}_${yearly ? "yearly" : "monthly"}` : null));
    setBusy(false); setOpening(false); mine.current = false;
    // No answer at all and the phone says it is offline (Jan 2): "Couldn't start checkout. Try again." sounded like our fault, and a
    // second try on the same dead connection got the same words. It names the cause; the line goes when the connection is back.
    setError(res?.status === 401 ? SIGN_IN_ENDED : body?.error ?? (!res && navigator.onLine === false ? (act === "checkout" ? CHECKOUT_OFFLINE : BILLING_OFFLINE) : "Couldn't start checkout. Try again."));
    // "Log in again" was only words (Jan 1): the way there, and back to this plan, is given with them
    setLoginHref(res?.status === 401 ? signInAgainHref(act === "checkout" ? `${id}_${yearly ? "yearly" : "monthly"}` : null) : null);
    // "You already have a plan… on your Account page" and "Your payment went through…" name a page and gave no way to it (Jan 1)
    setAccountHref(res?.status === 409 && body?.account === "/account" ? "/account" : null);
  }
  return (
    <div ref={box} className="flex flex-col gap-1.5">
      <button type="button" className={cls} disabled={busy || anyOpening} onClick={() => void start()} data-testid={tid(`checkout-${id}`)}>
        {/* a used trial (Dec 23): the button said "Start trial" and checkout charged at once. It names the plan instead. */}
        {busy ? "Opening checkout…" : tier === "free" ? (label ?? (ctx.trialed ? `Get ${name}` : "Start trial")) : act === "checkout" ? `Get ${name}` : `Switch to ${name}`}
      </button>
      {error && <p role="alert" className="text-xs text-warning">{error}{/* on a line of its own: inside the sentence, its 44 px of tap height pushed the sentence's two lines far apart (walk-through, Jan 1) */}{accountHref && <>{" "}<Link href={accountHref} data-testid={tid(`to-account-${id}`)} className="flex min-h-11 w-fit items-center font-semibold underline underline-offset-4">Open Account</Link></>}{loginHref && <>{" "}<Link href={loginHref} prefetch={false} data-testid={tid(`log-in-again-${id}`)} className="flex min-h-11 w-fit items-center font-semibold underline underline-offset-4">Log in</Link></>}</p>}
      {trialUsed && !error && !busy && <p role="status" data-testid={tid(`trial-used-${id}`)} className="text-xs text-muted">{trialUsedNote(name)}</p>}
      {left && !trialUsed && !error && !busy && <p ref={leftNote} role="status" data-testid={tid(`left-${id}`)} className="text-xs text-muted">{LEFT_NOTE}</p>}
    </div>
  );
}
