"use client";
// Tier cards with a monthly/annual toggle (docs/01 § Tiers). Prices come from config/site.json prices_usd (owner, Nov 18:
// Pro $11.99/mo or $119.99/yr, Premium $19.99/mo or $199.99/yr (yearly = 2 months free, Marc + Q Nov 20); 7-day trial on both). In demo mode every button opens Best bets, since everything is already unlocked.
// Paid mode: Start trial → /api/stripe/checkout (sign in first); "Coming soon" until Stripe is configured.
// T-291 #12: the server passes what it knows (`ctx`: billing, accounts, signed in, plan), so the first HTML has the
// right button; /api/me takes over once it answers. Before T-291 the buttons read "Coming soon" until /api/me came back.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Tier } from "@/lib/entitlements";
import { useMe } from "@/lib/me";
import { yearlySavings } from "@/lib/billing/plans";
import { track } from "@/lib/telemetry";
import { behindWords, usd } from "@/lib/format";
import { SITE } from "@/lib/site";
import { FREE_BEST_BETS_A_DAY } from "@/lib/entitlements";
import { FREE_CHECK_LIMIT_LINE, PRO_CHECKER_POINT } from "@/lib/check/copy";
import { CONNECTOR_NAME, connectorAllowance } from "@/lib/connector-plan";

/** Owner, Dec 1 2026: parlays lead the paid plans. */
export const PARLAY_POINT = "Built parlays: pick a payout like 2–3x and get 3 parlays of different games that pay it";

export const PLANS = [
  { id: "free", name: "Free", monthly: 0, yearly: 0, line: "See how it works.",
    points: [`${FREE_BEST_BETS_A_DAY} of today's best bets, picked at random each day`, "Prices {delay}", "Estimated return shown as a range", "Exact numbers on 3 bets a day", FREE_CHECK_LIMIT_LINE, "1 saved view · 10 bets in My list", "Results and win-chance charts", "Kalshi markets: prices, volume, Kalshi Combos"] },
  { id: "pro", name: "Pro", monthly: SITE.prices.pro_monthly, yearly: SITE.prices.pro_yearly, line: "For people who bet every week.",
    points: [PARLAY_POINT, "Every Best bet, live prices, no row limit", "Exact estimated return on every bet", "Every best bet, every filter", "Full price check: order book, stake table, how much you can bet", PRO_CHECKER_POINT, "Alerts by email (checked once a day) and in the browser while Kismet is open, 20 rules", `${CONNECTOR_NAME}: ${connectorAllowance("pro")}`, "My bets with profit and closing-price tracking", "25 saved views · 3 dashboards · CSV export", "Kalshi markets: prices, volume, Kalshi Combos"] },
  { id: "premium", name: "Premium", monthly: SITE.prices.premium_monthly, yearly: SITE.prices.premium_yearly, line: "Everything in Pro, plus new features first.",
    points: ["Everything in Pro, built parlays included", `${CONNECTOR_NAME}: ${connectorAllowance("premium")}`, "Combos: suggested 2- and 3-leg bets built from Best bets, plus the combo tray", "100 alert rules", "Unlimited saved views and dashboards"] },
] as const;

/** Yearly savings from the prices (T-291 #15): per plan on its card, the largest on the toggle as "up to". */
const SAVE = yearlySavings(SITE.prices);
const savePct = (id: string) => (id === "pro" ? SAVE.pro : id === "premium" ? SAVE.premium : 0);

/** What the plan buttons need to know; the server's answer first, then /api/me's. */
export interface PlanCtx { demo: boolean; auth: boolean; billing: boolean; signedIn: boolean; tier: Tier }

function useCtx(initial: PlanCtx): PlanCtx {
  const me = useMe();
  return me ? { demo: me.demo, auth: me.auth, billing: me.billing, signedIn: !!me.user, tier: me.tier } : initial;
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

const KALSHI_POINT = "Kalshi markets: prices, volume, Kalshi Combos";
/** UI v2 (docs/design/ui-v2/Plans): the short list each card shows; the full list is the Compare plans table below the cards. */
const SHORT: Record<string, readonly string[]> = {
  pro: ["Every best bet, all payout ranges", PRO_CHECKER_POINT, "Built parlays at the payout you pick", "Alerts by email and in the browser", KALSHI_POINT],
  premium: ["Everything in Pro, built parlays included", "Combos: suggested 2- and 3-leg bets, plus the combo tray", "New features first"],
  free: [`${FREE_BEST_BETS_A_DAY} of today's best bets, picked at random each day`, FREE_CHECK_LIMIT_LINE, "Results and win-chance charts", KALSHI_POINT],
};
/** Cards in the mockup's order: Pro first (highlighted), then Premium, then Free. */
const ORDER = ["pro", "premium", "free"] as const;
/** "2 months free": whole months the yearly price saves against 12 monthly payments, from config/site.json (Pro, the plan we lead with). */
export const MONTHS_FREE = Math.round((SITE.prices.pro_monthly * 12 - SITE.prices.pro_yearly) / SITE.prices.pro_monthly);
export const DISCLAIMER_LINE = "Market analytics, not financial advice. Based on past results. 18+.";
const money2 = (x: number) => usd(Math.round(x * 100) / 100);

export function Plans({ delay, ctx: initial, sticky = false }: { delay: number; ctx: PlanCtx; sticky?: boolean }) {
  const [annual, setAnnual] = useState(true);   // UI v2 (docs/design/ui-v2/Plans): yearly is pre-selected
  const [resume, setResume] = useState<string | null>(null);
  const [chosen, setChosen] = useState<"pro" | "premium">("pro");   // the plan the sticky button buys; tapping a paid card picks it
  useEffect(() => {   // the page is prerendered (T-295): read the query once in the browser
    const st = startParam();
    if (st) { setAnnual(st.annual); setResume(st.id); if (st.id === "pro" || st.id === "premium") setChosen(st.id); }
  }, []);
  const ctx = useCtx(initial);
  const demo = ctx.demo;
  // The sticky bar shows only once the chosen card's own button has scrolled above the screen, so it never covers the cards on the first screen.
  const cards = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!sticky) return;
    let raf = 0;
    const check = () => {
      raf = 0;
      const el = cards.current?.querySelector(`[data-plan-button="${chosen}"]`);
      setPast(!!el && el.getBoundingClientRect().bottom < 0);   // the card's own button is above the screen
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    check();
    addEventListener("scroll", onScroll, { passive: true });
    return () => { removeEventListener("scroll", onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [sticky, chosen]);
  const sel = PLANS.find((p) => p.id === chosen)!;
  return (
    <div className={`flex flex-col gap-3.5 ${sticky ? "pb-40" : ""}`}>
      <div role="radiogroup" aria-label="Billing period" className="grid max-w-md grid-cols-2 rounded-button border border-border bg-surface p-1 text-sm">
        {[false, true].map((a) => (
          <button key={String(a)} type="button" role="radio" aria-checked={annual === a} onClick={() => setAnnual(a)}
            className={`min-h-11 rounded-[10px] ${annual === a ? "bg-accent font-bold text-on-accent" : "font-semibold text-muted hover:text-text"}`}>
            {a ? <>Yearly{MONTHS_FREE > 0 && <> · {MONTHS_FREE} months free</>}</> : "Monthly"}
          </button>
        ))}
      </div>
      <div ref={cards} className="mt-1.5 grid gap-3.5 md:grid-cols-3">
        {ORDER.map((id) => {
          const p = PLANS.find((x) => x.id === id)!;
          const featured = p.id === "pro";
          const paid = p.id !== "free";
          const perMonth = annual ? p.yearly / 12 : p.monthly;
          return (
            <section key={p.id} aria-labelledby={`plan-${p.id}`} data-chosen={paid && chosen === p.id ? "true" : undefined}
              onClick={paid ? () => setChosen(p.id as "pro" | "premium") : undefined}
              className={`relative flex flex-col gap-3 rounded-[20px] bg-surface p-[18px] ${featured ? "border-2 border-accent" : "border border-border"} ${paid && chosen === p.id && !featured ? "border-accent" : ""}`}>
              {featured && <span className="absolute -top-[11px] right-4 rounded-full bg-accent px-2.5 py-1 text-[11px] font-extrabold tracking-[0.06em] text-on-accent">MOST POPULAR</span>}
              <div className="flex items-baseline justify-between gap-3">
                <h2 id={`plan-${p.id}`} className="font-heading text-xl font-extrabold">{p.name}</h2>
                <span>
                  <span className="font-heading text-2xl font-extrabold" data-testid={`price-period-${p.id}`}>{paid ? usd(annual ? p.yearly : p.monthly) : usd(0)}</span>
                  <span className="text-[13px] text-muted">{paid ? (annual ? "/yr" : "/mo") : ""}</span>
                </span>
              </div>
              <p className="-mt-2 text-[13px] text-muted">
                {!paid ? <>Free forever · <span data-testid="price-free">{usd(0)}</span> a month</>
                  : annual ? <>{usd(p.yearly)} billed yearly · that&apos;s <span data-testid={`price-${p.id}`}>{money2(perMonth)}</span>/mo{savePct(p.id) > 0 && <span data-testid={`save-${p.id}`}> · save {savePct(p.id)}%</span>}</>
                  : <><span data-testid={`price-${p.id}`}>{money2(perMonth)}</span> a month · 7-day free trial</>}
              </p>
              <ul className="flex flex-col gap-1.5 text-sm leading-snug">
                {SHORT[p.id]!.map((x) => (
                  <li key={x} className="flex gap-2">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.4" className="mt-0.5 shrink-0" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    {x.replace("{delay}", behindWords(delay))}
                  </li>
                ))}
              </ul>
              {/* the plan's full list, one tap away (the Compare plans table below has it too) */}
              <details className="text-sm" onClick={(e) => e.stopPropagation()}>
                <summary className="flex min-h-11 cursor-pointer list-none items-center font-semibold text-accent [&::-webkit-details-marker]:hidden">Everything in {p.name}</summary>
                <div className="flex flex-col gap-1.5 pb-1 text-soft">
                  {p.points.map((x) => <p key={x}>{x.replace("{delay}", behindWords(delay))}</p>)}
                </div>
              </details>
              <div data-plan-button={p.id} onClick={(e) => e.stopPropagation()}>
                <PlanButton resume={resume === p.id} id={p.id} annual={annual} ctx={ctx} featured={featured} />
              </div>
            </section>
          );
        })}
      </div>
      {demo && <p className="text-xs text-muted">Demo: every feature is unlocked. No account or card needed.</p>}
      {/* The phone-first call to action, fixed to the screen above the tab bar: the chosen plan and period, the same checkout as its card. */}
      {sticky && past && (
        <div data-testid="plans-sticky" className="fixed inset-x-0 bottom-[calc(82px+env(safe-area-inset-bottom))] z-30 border-t border-border bg-background px-5 pb-3 pt-3.5 lg:bottom-0 lg:pb-5">
          <div className="mx-auto flex max-w-md flex-col gap-2">
            <PlanButton id={sel.id} annual={annual} ctx={ctx} featured bar
              label={`Get ${sel.name} · ${usd(annual ? sel.yearly : sel.monthly)}/${annual ? "yr" : "mo"}`} />
            <span className="text-center text-xs leading-normal text-faint">
              {annual ? `That's ${money2(sel.yearly / 12)}/mo. ` : ""}Cancel anytime. {DISCLAIMER_LINE}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function PlanButton({ id, annual, ctx, featured, resume = false, bar = false, label }: { id: string; annual: boolean; ctx: PlanCtx; featured: boolean; resume?: boolean; bar?: boolean; label?: string }) {
  const [busy, setBusy] = useState(false);
  const resumed = useRef(false);
  const ready = resume && !ctx.demo && ctx.billing && ctx.signedIn && ctx.tier === "free";
  useEffect(() => {   // #32: back from sign-up with this plan chosen: open its checkout once
    if (!ready || resumed.current) return;
    resumed.current = true;
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  const [error, setError] = useState("");
  const cls = `flex ${bar ? "min-h-[52px] text-base font-bold" : "min-h-11 font-semibold"} w-full items-center justify-center rounded-button px-4 disabled:cursor-not-allowed disabled:opacity-60 ${featured ? "bg-accent text-on-accent hover:bg-accent-hover" : "border border-border bg-muted-bg hover:border-accent-border"}`;
  const tid = (t: string) => (bar ? undefined : t);   // the sticky copy carries no testids (one button per test id)
  // P9: a signed-in Free user saw "Start free" on the plan they already have. T-291 #14: everyone else signs up.
  if (id === "free") return ctx.signedIn && ctx.tier === "free"
    ? <Link href="/account" className={cls}>Your plan</Link>
    : <Link href="/signup" className={cls} data-testid="start-free">Start free</Link>;
  if (ctx.demo) return <Link href="/" className={cls}>{label ?? "Start trial"}</Link>;
  if (!ctx.billing) return <button type="button" disabled className={cls}>Coming soon</button>;
  if (!ctx.signedIn) {
    const back = `/pricing?start=${id}_${annual ? "yearly" : "monthly"}`;
    return <Link href={`/signup?next=${encodeURIComponent(back)}`} className={cls} data-testid={tid(`start-trial-${id}`)}>{label ?? "Start trial"}</Link>;
  }
  if (ctx.tier === id) return <Link href="/account" className={cls}>Your plan</Link>;
  const tier = ctx.tier;

  async function start() {
    setBusy(true);
    setError("");
    if (tier === "free") track("checkout_started");
    // Already paying: plan changes go through the Stripe portal, never a second subscription.
    const res = await (tier === "free"
      ? fetch("/api/stripe/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: `${id}_${annual ? "yearly" : "monthly"}` }),
      })
      : fetch("/api/stripe/portal", { method: "POST" })).catch(() => null);
    const body = await res?.json().catch(() => null);
    if (res?.ok && body?.url) return window.location.assign(body.url);
    setBusy(false);
    setError(body?.error ?? "Couldn't start checkout. Try again.");
  }
  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" className={cls} disabled={busy} onClick={start} data-testid={tid(`checkout-${id}`)}>
        {busy ? "Opening checkout…" : tier === "free" ? (label ?? "Start trial") : `Switch to ${id === "pro" ? "Pro" : "Premium"}`}
      </button>
      {error && <p role="alert" className="text-xs text-warning">{error}</p>}
    </div>
  );
}
