// Parlay (overhaul step 5): "Pick 2 or more bets. They all have to win." A "Your parlay" box on top, today's bets below as simple cards (ParlayBuilder).
// The builder is Premium's (lib/beta.ts combos); Free and Pro get one small upsell card and the checker links.
import Link from "next/link";
import { getMe } from "@/lib/auth/server";
import { canBeta } from "@/lib/beta";
import { COMBOS_PAGE_FREE_PRO } from "@/lib/check/copy";
import { pausedResponse } from "@/lib/account/pause";
import { parlayBets, type ParlayBet } from "@/lib/data/parlayBets";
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
    return await sharedFlag(`parlay-bets:${me.tier}`, async () => {
      preloadKalshi();
      const store = await getStoreFor(me.tier);
      const ks = await getKalshiHomeStore(store).catch(() => undefined);   // Kalshi games first (Marc, Dec 8: Kalshi is the main platform)
      return parlayBets(store, undefined, ks);
    });
  } catch {
    return [];
  }
}

/** Check a bet or a parlay you found elsewhere. Two full-size buttons right under the title (owner, Dec 23: they were small text links
 *  under the whole list, "I have to scroll all the way down ... really small writing"). */
function CheckLinks() {
  const btn = "inline-flex min-h-12 items-center justify-center rounded-button border border-border bg-surface px-3 text-center text-[15px] font-semibold text-text hover:border-accent-border";
  return (
    <nav aria-label="Check a bet or parlay" data-testid="parlay-checks" className="grid grid-cols-2 gap-2.5">
      <Link href="/check/combo" className={btn}>Check a parlay</Link>
      <Link href="/check" className={btn}>Check a bet</Link>
    </nav>
  );
}

export default async function Page() {
  const me = await getMe();
  // The page is dynamic (getMe reads the cookies). No <Suspense>: React would outline a big boundary into a <template> that streams in after the footer (T-wt3k).
  const allowed = canBeta(me, "combos");
  const bets = allowed ? await firstBets(me) : [];
  // M4: on a zero-picks day every plan reads the honest line first; the builder is Premium's, the others get one upsell card
  const none = !allowed && await getStoreFor(me.tier).then((st) => noPicks(st.meta), () => false);
  return (
    <div className="mx-auto grid w-full max-w-[760px] grid-cols-1 gap-4">
      <div>
        <h1 className="font-[family-name:var(--font-inter-tight),Inter,sans-serif] text-[30px] font-extrabold leading-tight tracking-[-0.02em]">Parlay</h1>
        <p className="mt-1 text-[15px] text-muted">Pick 2 or more bets. They all have to win.</p>
      </div>
      <CheckLinks />
      {allowed ? (
        <ParlayBuilder bets={bets} />
      ) : (
        <>
        {none && <p data-testid="combos-honest" className="text-[15px] text-muted">{HONEST_LINE}</p>}
        <div data-testid="combos-upgrade" className="flex flex-col items-start gap-3 rounded-[18px] border border-border bg-surface p-4">
          <p className="text-sm text-soft"><Link href="/check/combo" className="text-accent-hover underline underline-offset-4">{COMBOS_PAGE_FREE_PRO.have}</Link> {COMBOS_PAGE_FREE_PRO.premium}</p>
          <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">See Premium</Link>
        </div>
        </>
      )}
    </div>
  );
}
