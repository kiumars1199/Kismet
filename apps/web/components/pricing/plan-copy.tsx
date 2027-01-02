// Plan copy (docs/01 § Tiers, docs/design/ui-v2/Plans), rendered on the server: each card's short list and its full list one tap
// away. Kept out of Plans.tsx (a client component the landing also loads) so these strings cost the `/` JS budget nothing.
import { behindWords } from "@/lib/format";
import { SITE } from "@/lib/site";
import { FREE_BETS_LINE } from "@/lib/entitlements";
import { FREE_CHECK_LIMIT_LINE, PRO_CHECKER_POINT } from "@/lib/check/copy";
import { CONNECTOR_NAME, connectorAllowance } from "@/lib/connector-plan";

/** Kalshi bets can be searched on every plan. In a bettor's words (it read "Kalshi bets in search and All bets": Dec 24); no "every",
 *  because Free's All bets list is capped (the Compare plans table has the limits). */
export const KALSHI_POINT = "Search Kalshi bets by team or topic";

/** What Premium's parlay builder is. It said "with as many bets as you like" (Jan 1): the builder takes up to 6 (lib/combos.ts MAX_LEGS,
 *  pinned to this line by test/pricing-true-statements.test.ts), and "no limit" is the parlay checker's, which the table says. */
export const PARLAY_POINT = "Parlays: build your own, up to 6 bets";

export const PLANS = [
  { id: "free", name: "Free", monthly: 0, yearly: 0, line: "See how it works.",
    points: [FREE_BETS_LINE, "Kalshi prices live · Polymarket {delay}", FREE_CHECK_LIMIT_LINE, "1 saved view · 10 bets in My list", "Results and win-chance charts", KALSHI_POINT] },
  { id: "pro", name: "Pro", monthly: SITE.prices.pro_monthly, yearly: SITE.prices.pro_yearly, line: "For people who bet every week.",
    points: ["Every bet in each payout range, no row limit", "Every filter", "Full price check: order book, stake table, how much you can bet", PRO_CHECKER_POINT, "Alerts by email and on your phone, even when Kismet is closed, no limit", `${CONNECTOR_NAME}: ${connectorAllowance("pro")}`, "My bets with profit and closing-price tracking", "25 saved views · 3 dashboards · CSV export", KALSHI_POINT] },
  { id: "premium", name: "Premium", monthly: SITE.prices.premium_monthly, yearly: SITE.prices.premium_yearly, line: "Everything in Pro, plus new features first.",
    points: ["Everything in Pro", `${CONNECTOR_NAME}: ${connectorAllowance("premium")}`, PARLAY_POINT, "Unlimited saved views and dashboards"] },
] as const;

/** UI v2 (docs/design/ui-v2/Plans): the short list each card shows; the full list is the Compare plans table below the cards. */
export const SHORT: Record<string, readonly string[]> = {
  pro: ["Every bet in each payout range", PRO_CHECKER_POINT, "Alerts by email and on your phone", KALSHI_POINT],
  premium: ["Everything in Pro", PARLAY_POINT, "New features first"],
  free: [FREE_BETS_LINE, FREE_CHECK_LIMIT_LINE, "Results and win-chance charts", KALSHI_POINT],
};

/** Each card's lists, for <Plans bodies={...}>: the short list, then "See everything in <plan>" (the Compare plans table has it too). */
export function planBodies(delay: number) {
  const words = (x: string) => x.replace("{delay}", behindWords(delay));
  return Object.fromEntries(PLANS.map((p) => [p.id, (
    <div key={p.id} className="flex flex-col gap-3">
      <ul className="flex flex-col gap-1.5 text-sm leading-snug">
        {SHORT[p.id]!.map((x) => (
          <li key={x} className="flex gap-2">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.4" className="mt-0.5 shrink-0" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            {words(x)}
          </li>
        ))}
      </ul>
      <details className="text-sm">
        {/* It read "Everything in Pro" with nothing to say it opens: a stray label on the Pro card, and on Premium's the line right under a
            bullet of nearly the same words (Dec 26). It now asks to be tapped, and its arrow turns when open. */}
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-semibold text-accent [&::-webkit-details-marker]:hidden">
          See everything in {p.name}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="shrink-0 transition-transform [details[open]_&]:rotate-180" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </summary>
        <div className="flex flex-col gap-1.5 pb-1 text-soft">
          {p.points.map((x) => <p key={x}>{words(x)}</p>)}
        </div>
      </details>
    </div>
  )]));
}
