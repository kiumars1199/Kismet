// /about: "How it works", the plain explainer and nothing else (owner, Dec 7: one short front page; / is the only front page).
// Where the chance comes from, what the payout means after the fee, that Kismet never places bets, the risk note, a link to the live
// record. No hero, sign-in form, sample bets, counters, results numbers or plan cards: the one button goes to /signup, plans are on /pricing.
// Campaign links (/j/<slug>) and the footer still land here. Static: it reads no data, cookies or headers, so signed-in visitors get the same page.
import Link from "next/link";
// The page's links (Dec 28): a tap on a slow connection showed nothing until the next page had loaded. See components/landing/Landing.tsx.
import { LinkPending } from "@/components/shell/LinkPending";
import { RISK_NOTE } from "@/components/trade/RiskNote";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { venueCopy } from "@/lib/venueCopy";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";
export const revalidate = 300;
export const metadata = { title: "How it works", description: "Where each chance comes from, what a payout means after the fee, and why Kismet never places bets for you.", alternates: { canonical: "/about" } };

const LINK = "inline-flex min-h-11 items-center font-medium text-accent-hover underline-offset-4 hover:underline";

export default function Page() {
  const kalshiOn = kalshiDataEnabled();
  const venue = kalshiOn ? "Kalshi" : "Polymarket";
  const copy = venueCopy(kalshiOn);
  const items: [string, string][] = [
    ["Where the chance comes from", "For sports we look up what sharp sportsbooks, the ones pros watch, give the same bet, and take their margin out. That is the chance we show. When we can't match a bet, it is the market's own price. Either way it is a guide, not a promise. Tap “Why this bet?” on any bet to see which one it is."],
    ["What the payout means", `“Pays 1.48x” means $10 comes back as $14.80 if the bet wins, after ${venue}'s fee. The fee is already in that number. Prices move, so the payout you see on ${venue} can differ a little.`],
    ["Kismet never places bets", `You tap through and bet yourself on ${venue}, with your own ${venue} account, or you don't. Kismet never places a bet, holds money or moves it for you. The list is the same for everyone: it's market analytics, not advice.`],
    ["Who can use it", copy.whoAnswer(SITE.minAge, SITE.countries)],
  ];
  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-7 pb-10 pt-2 md:pt-10">
      <div className="flex flex-col gap-2.5">
        <h1 className="font-heading text-[32px] font-bold leading-[1.08] tracking-[-0.03em] sm:text-[44px]">How it works</h1>
        {/* The venue is said first, in plain words, as on the home page (owner, Dec 23: "so a baby knows what we do"). This page opened with
            "today's Kalshi bets" and never said what Kalshi is (Jan 2): ads and shared links land here too. */}
        <p data-testid="about-lead" className="text-[17px] leading-snug text-soft">{kalshiOn ? "Kalshi is a US site" : "Polymarket is a site"} where you bet on sports and events. Kismet lists its bets most likely to win today, with the chance, the payout and what $10 pays.</p>
      </div>

      <div className="flex flex-col gap-5">
        {items.map(([h, p]) => (
          <section key={h} className="flex flex-col gap-1.5 border-t border-border pt-4">
            <h2 className="text-[19px] font-semibold">{h}</h2>
            <p className="text-[16px] leading-relaxed text-soft">{p}</p>
          </section>
        ))}
        <section className="flex flex-col gap-1.5 border-t border-border pt-4" data-testid="about-risk">
          <h2 className="text-[19px] font-semibold">Any bet can lose</h2>
          <p className="text-[16px] leading-relaxed text-soft">Even the likely ones lose sometimes, and past results don&apos;t promise future ones. {RISK_NOTE}</p>
          <Link href="/results" className={`${LINK} w-fit`}>See how bets did live<LinkPending late /></Link>
        </section>
      </div>

      <div className="flex flex-col items-stretch gap-1 border-t border-border pt-5 sm:items-start">
        {/* signed in, a sign-up button is for someone else: straight to the bets (Dec 24) */}
        <Link href="/" data-testid="about-today" className="hidden min-h-14 items-center justify-center rounded-input bg-accent px-8 text-[17px] font-semibold text-on-accent transition-colors hover:bg-accent-hover [[data-session=in]_&]:inline-flex">Go to today&apos;s bets<LinkPending late /></Link>
        <Link href="/signup" data-testid="about-cta" className="[[data-session=in]_&]:hidden inline-flex min-h-14 items-center justify-center rounded-input bg-accent px-8 text-[17px] font-semibold text-on-accent transition-colors hover:bg-accent-hover">See today&apos;s bets, free<LinkPending late /></Link>
        <Link href="/pricing" className={`${LINK} self-center sm:self-start`}>See plans<LinkPending late /></Link>
      </div>
    </article>
  );
}
