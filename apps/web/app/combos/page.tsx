// Combos (docs/19 P5, docs/18 §5): browse combos by payout (2x+, 3x+, 5x+, 10x+). Same for every Premium user:
// validated Best bets on different events closing within a day (cautious chance beats the price); while nothing validates (M4), the honest
// list's most likely bets, each combo with its chance, payout and, for Kalshi, what Kalshi's combo price adds.
// Live since Nov 21 (owner decision). Premium (lib/entitlements); Free and Pro get what it is and the upgrade link.
import Link from "next/link";
import { getMe } from "@/lib/auth/server";
import { canBeta } from "@/lib/beta";
import { COMBOS_PAGE_FREE_PRO } from "@/lib/check/copy";
import { pausedResponse } from "@/lib/account/pause";
import { browseAll, gateCombos, type CombosResponse, type ComboPays } from "@/lib/data/combos";
import { COMBO_TABS } from "@/lib/combo-tabs";
import { getStoreFor } from "@/lib/data/store";
import { ComboBrowser } from "./ComboBrowser";
import { HONEST_LINE, noPicks } from "@/lib/zeroPicks";

export const metadata = { title: "Parlay", description: "Two- and three-leg combos on different events, by payout.", alternates: { canonical: "/combos" } };
export const dynamic = "force-dynamic";

/** All four payout lists (2x+, 3x+, 5x+, 10x+), built here so they are in the first HTML (T-wt3j): fetched in the browser they arrived after the footer had been painted, and the
 *  footer jumped by the list's whole height; and a payout tap that waited for the API moved the page on a slow connection. With all four in hand, a tap is instant (no request).
 *  Only for a Premium viewer the same way /api/combos is (canBeta + the tier's own gating); anything else, or a store that cannot load, returns undefined and the browser asks the API
 *  as before (with the room held). */
async function firstLists(me: Awaited<ReturnType<typeof getMe>>): Promise<{ lists: Record<ComboPays, CombosResponse>; counts: number[] } | undefined> {
  try {
    if (!canBeta(me, "combos") || pausedResponse(me)) return undefined;
    const store = await getStoreFor(me.tier);
    // each tab's own bucket [floor, next floor), so a list isn't filled by combos of the next tab (validated legs only: lib/data/combos.ts)
    const all = browseAll(store, COMBO_TABS);   // one filtered list for the four tabs and their counts
    const lists = Object.fromEntries(COMBO_TABS.map((t) => [t.pays, gateCombos(all.lists[t.pays] ?? [], me.tier)])) as Record<ComboPays, CombosResponse>;
    return { lists, counts: all.counts };
  } catch {
    return undefined;
  }
}

/** Check a bet or a parlay you found elsewhere: no longer tabs (Dec 8), so the Parlay page offers both. A function component, so a rendered page tree stays plain data for the tests. */
function CheckLinks() {
  return (
    <nav aria-label="Check a bet" data-testid="parlay-checks" className="flex flex-col gap-2 min-[480px]:flex-row">
      <Link href="/check" className="inline-flex min-h-11 items-center justify-center rounded-input border border-border bg-surface px-4 text-sm font-semibold text-text hover:bg-raised">Check a bet you found on Kalshi</Link>
      <Link href="/check/combo" className="inline-flex min-h-11 items-center justify-center rounded-input border border-border bg-surface px-4 text-sm font-semibold text-text hover:bg-raised">Check a parlay you built</Link>
    </nav>
  );
}

export default async function Page() {
  const me = await getMe();
  // No <Suspense> around the browser (T-wt3k): React outlines a boundary bigger than ~13 kB into a <template> that streams in after the footer, and the footer jumps when it lands.
  // The page is dynamic (getMe reads the cookies), so useSearchParams in the browser needs no boundary: it reads the URL itself, which stays right when Back or Forward restores the page from the router cache.
  const allowed = canBeta(me, "combos");
  const first = allowed ? await firstLists(me) : undefined;
  // M4: on a zero-picks day every plan reads the honest line first; Premium then gets combos of the most likely bets, the others their upsell
  const none = !allowed && await getStoreFor(me.tier).then((st) => noPicks(st.meta), () => false);
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 md:max-w-[960px]">
      <div>
        <h1 className="font-[family-name:var(--font-inter-tight),Inter,sans-serif] text-[30px] font-extrabold leading-tight tracking-[-0.02em]">Parlay</h1>
        <p className="mt-1 text-[15px] text-muted">Pick a payout. Every leg has to win, so the chance is lower.</p>
      </div>
      <CheckLinks />
      {allowed ? (
        <ComboBrowser lists={first?.lists} counts={first?.counts} />
      ) : (
        <>
        {none && <p data-testid="combos-honest" className="text-[15px] text-muted">{HONEST_LINE}</p>}
        <div data-testid="combos-upgrade" className="flex flex-col items-start gap-3 rounded-card border border-border bg-surface p-5">
          <p className="text-sm text-soft">
            <Link href="/check/combo" className="text-accent-hover underline-offset-4 hover:underline">{COMBOS_PAGE_FREE_PRO.have}</Link>{" "}
            {COMBOS_PAGE_FREE_PRO.premium}
          </p>
          <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">See Premium</Link>
        </div>
        </>
      )}
    </div>
  );
}
