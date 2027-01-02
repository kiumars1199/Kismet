// / (docs/19 P1, T-276, T-295): the landing, prerendered and revalidated (lib/static-routes.ts), so a signed-out visitor
// gets cached HTML from the edge. Signed-in users and demo mode never reach this page: middleware.ts rewrites their `/`
// to /bets (Best bets). A signed-out /?m=… deep link goes to that bet's page /m/<id> (its teaser, M7); a build without accounts
// configured keeps the old rule: bare / is the landing, any product query shows the Free Best bets (also a rewrite).
import { Landing } from "@/components/landing/Landing";
import { FREE_BETS_LINE } from "@/lib/entitlements";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";

export const dynamic = "force-static";
export const revalidate = 60;   // LANDING_REVALIDATE_S: the page there is, at once, while the next one is made (never dropped: NEVER_DROPPED)

const venue = kalshiDataEnabled() ? "Kalshi" : "Polymarket";   // K1: Kalshi data on (the owner's switch): the page names Kalshi

export const metadata = {
  title: { absolute: `Kismet · Which ${venue} bets are most likely to win?` },
  description: `Placing a bet or two? See the open ${venue} bets most likely to win at each payout, where each chance comes from, and what $10 pays. ${FREE_BETS_LINE}, free. No card.`,
  // one address for the homepage (Dec 25): invite and campaign links (/?ref=…, /?view=…) are the same page, not copies for a search engine
  alternates: { canonical: "/" },
};

export default function Page() {
  return <Landing />;
}
