// Parlay (overhaul step 5): "Pick 2 or more bets. They all have to win." A "Your parlay" box on top, today's bets below as simple cards (ParlayBuilder).
// The builder is Premium's (lib/beta.ts combos); Free and Pro get the parlay checker itself, with one small Premium card under it (Dec 24: the tab was
// two buttons and an upsell, nothing to do on it).
import { LinkPending } from "@/components/shell/LinkPending";
import { Suspense } from "react";
import Link from "next/link";
import { ComboClient } from "@/components/check/ComboClient";
import { getMe } from "@/lib/auth/server";
import { canBeta } from "@/lib/beta";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { reservedLegs } from "@/lib/check/comboLegs";
import { COMBOS_PAGE_FREE_PRO } from "@/lib/check/copy";
import { pausedResponse } from "@/lib/account/pause";
import { parlayAtLivePrices, parlayBets, type ParlayBet } from "@/lib/data/parlayBets";
import { getStoreFor } from "@/lib/data/store";
import { getKalshiHomeStore, preloadKalshi } from "@/lib/data/kalshi-home";
import { sharedFlag } from "@/lib/data/shared-page";
import { ParlayBuilder } from "./ParlayBuilder";
import { HONEST_LINE, noPicks } from "@/lib/zeroPicks";

export const metadata = { title: "Parlay", description: "Pick 2 or more bets. They all have to win.", alternates: { canonical: "/combos" } };
export const dynamic = "force-dynamic";

/** Today's bets, built here so they are in the first HTML (no list arriving after the footer). Only for a viewer who has the builder; a store that cannot load gives none. */
async function firstBets(me: Awaited<ReturnType<typeof getMe>>): Promise<ParlayBet[]> {
  try {
    if (!canBeta(me, "combos") || pausedResponse(me)) return [];
    // The same list for everyone on the plan, so every server shares it: a fresh one answers without loading the bet data
    let own: ParlayBet[] | undefined;   // this server's, made without Kalshi's list: shown, but not kept for everyone (Jan 2)
    const bets = await sharedFlag(`parlay-bets:${me.tier}`, async () => {
      preloadKalshi();
      const store = await getStoreFor(me.tier);
      const ks = await getKalshiHomeStore(store).catch(() => undefined);   // Kalshi games first (Marc, Dec 8: Kalshi is the main platform)
      const made = parlayBets(store, undefined, ks);
      if (!ks && kalshiDataEnabled()) { own = made; throw new Error("no Kalshi data"); }
      return made;
    }).catch((e: unknown) => { if (own) return own; throw e; });
    return await parlayAtLivePrices(bets, { sorted: true });
  } catch {
    return [];
  }
}

/** Check a bet or a parlay you found elsewhere: two big buttons at the top (Marc, Dec 24: they were small links at the very bottom). */
function CheckLinks() {
  return (
    <nav aria-label="Check a bet or parlay" data-testid="parlay-checks" className="grid grid-cols-2 gap-3">
      {[["/check/combo", "Check a parlay"], ["/check", "Check a bet"]].map(([href, label]) => (
        <Link key={href} href={href!} className="flex min-h-14 items-center justify-center rounded-[18px] border border-accent-border bg-surface px-3 text-center text-base font-semibold text-accent hover:bg-raised">{label}<LinkPending late /></Link>
      ))}
    </nav>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function Page({ searchParams }: { searchParams: Promise<{ m?: string | string[]; legs?: string | string[] }> }) {
  const me = await getMe();
  // The page is dynamic (getMe reads the cookies). No <Suspense>: React would outline a big boundary into a <template> that streams in after the footer (T-wt3k).
  const allowed = canBeta(me, "combos");
  const bets = allowed ? await firstBets(me) : [];
  const { m, legs } = await searchParams;
  // M4: on a zero-picks day every plan reads the honest line first; the builder is Premium's, the others get one upsell card
  const none = !allowed && await getStoreFor(me.tier).then((st) => noPicks(st.meta), () => false);
  return (
    <div className="mx-auto grid w-full max-w-[760px] grid-cols-1 gap-4">
      <div>
        <h1 className="font-[family-name:var(--font-inter-tight),Inter,sans-serif] text-[30px] font-extrabold leading-tight tracking-[-0.02em]">Parlay</h1>
        <p className="mt-1 text-[15px] text-muted">Pick 2 or more bets. They all have to win.</p>
      </div>
      {allowed ? (
        <>
        <CheckLinks />
        <ParlayBuilder bets={bets} />
        </>
      ) : (
        <>
        {none && <p data-testid="combos-honest" className="text-[15px] text-muted">{HONEST_LINE}</p>}
        <Suspense fallback={<div className="h-11" aria-hidden="true" />}>
          <ComboClient reserve={reservedLegs(one(m), one(legs))} path="/combos" below={<>
            <p className="text-[15px] text-muted">Only one bet? <Link href="/check" className="inline-flex min-h-11 items-center text-accent-hover underline-offset-4 hover:underline">Check a bet<LinkPending late /></Link></p>
            <div data-testid="combos-upgrade" className="flex flex-col items-start gap-3 rounded-[18px] border border-border bg-surface p-4">
              <p className="text-sm text-soft">{COMBOS_PAGE_FREE_PRO.premium}</p>
              <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">See Premium<LinkPending late /></Link>
            </div>
          </>} />
        </Suspense>
        </>
      )}
    </div>
  );
}
