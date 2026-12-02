// Plan copy (docs/01 § Tiers, docs/design/ui-v2/Plans), rendered on the server: each card's short list and its full list one tap
// away. Kept out of Plans.tsx (a client component the landing also loads) so these strings cost the `/` JS budget nothing.
import { behindWords } from "@/lib/format";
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

const KALSHI_POINT = "Kalshi markets: prices, volume, Kalshi Combos";
/** UI v2 (docs/design/ui-v2/Plans): the short list each card shows; the full list is the Compare plans table below the cards. */
export const SHORT: Record<string, readonly string[]> = {
  pro: ["Every best bet, all payout ranges", PRO_CHECKER_POINT, "Built parlays at the payout you pick", "Alerts by email and in the browser", KALSHI_POINT],
  premium: ["Everything in Pro, built parlays included", "Combos: suggested 2- and 3-leg bets, plus the combo tray", "New features first"],
  free: [`${FREE_BEST_BETS_A_DAY} of today's best bets, picked at random each day`, FREE_CHECK_LIMIT_LINE, "Results and win-chance charts", KALSHI_POINT],
};

/** Each card's lists, for <Plans bodies={...}>: the short list, then "Everything in <plan>" (the Compare plans table has it too). */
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
        <summary className="flex min-h-11 cursor-pointer list-none items-center font-semibold text-accent [&::-webkit-details-marker]:hidden">Everything in {p.name}</summary>
        <div className="flex flex-col gap-1.5 pb-1 text-soft">
          {p.points.map((x) => <p key={x}>{words(x)}</p>)}
        </div>
      </details>
    </div>
  )]));
}
