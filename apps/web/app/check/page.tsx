// Bet checker (SPEC F1): paste a link or search, see our chance, the market's price, the payout, the edge and a 0–100 score.
// The answer depends only on market, side, price and stake, never on who is asking.
import Link from "next/link";
import { headers } from "next/headers";
import { after } from "next/server";
import { Suspense } from "react";
import { CheckClient } from "@/components/check/CheckClient";
import { getMe } from "@/lib/auth/server";
import { checkWouldLimit } from "@/lib/check/limit";
import { isOpenIn } from "@/lib/check/open";
import { getStoreFor } from "@/lib/data/store";

export const metadata = { title: "Check a bet", description: "Paste a Kalshi or Polymarket link, or type a team, and see the bet's chance, its price and what it pays.", alternates: { canonical: "/check" } };

type Search = Record<string, string | string[] | undefined>;

async function limitedNow(m: string, side: 0 | 1): Promise<boolean> {
  try {
    const me = await getMe();
    // The counter first: it is one small read, and for nearly everyone it says "not used". Only a used-up check needs the store (a fresh server
    // takes seconds to load it: this page took 3.4 s, Dec 23); otherwise the store loads behind the page, for the /api/check call that follows.
    if ((await checkWouldLimit(new Request("http://page.local/check", { headers: await headers() }), me.tier, me.user?.id, m, side)) !== true) {
      after(async () => { await getStoreFor(me.tier).catch(() => undefined); });
      return false;
    }
    const store = await getStoreFor(me.tier);
    const market = store.byId.get(m) ?? store.flagsById.get(m);
    return !!market && isOpenIn(market, store) && market.sides.some((x) => x.side_index === side);   // otherwise the API answers with a note, not the limit
  } catch {
    return false;
  }
}

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const m = typeof sp.m === "string" ? sp.m : undefined;
  // T-wt2i: the day's real limit state, read here without consuming a check (same counter and key as /api/check: the account, or the
  // signed-out device). When Free's check is already used by another market, the limit card is in the first HTML, with no skeleton
  // and no reserved screenful that would collapse later. Anything unknown (a paid plan, no ?m=, an unknown market, a store that can't
  // say) keeps the reservation until the API answers: the height is never released on a guess.
  const limited = m ? await limitedNow(m, sp.side === "1" ? 1 : 0) : false;
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5">
      <div>
        <h1 className="font-heading text-[30px] font-extrabold leading-tight">Check a bet</h1>
        <p className="mt-1 text-[15px] leading-normal text-muted">Paste a Kalshi or Polymarket link, or search. We&apos;ll show its chance, its price and what it pays.</p>
        {/* Marc, Dec 24: the way to the parlay checker was small writing (a 14px text link here). A switch the width of the page: where you
            are, and the other checker. The link's name is still "Check a parlay", as on the Parlay tab and in the footer. */}
        <nav aria-label="Check one bet or a parlay" data-testid="check-switch" className="mt-3 grid grid-cols-2 gap-1 rounded-[14px] border border-border bg-surface p-1">
          <span aria-current="page" className="flex min-h-11 items-center justify-center rounded-[10px] bg-raised text-[15px] font-semibold text-text">One bet</span>
          <Link href="/check/combo" aria-label="Check a parlay" className="flex min-h-11 items-center justify-center rounded-[10px] text-[15px] font-semibold text-accent-hover hover:bg-raised">Parlay</Link>
        </nav>
      </div>
      <Suspense fallback={<div className="h-11" aria-hidden="true" />}>
        <CheckClient limitedNow={limited} />
      </Suspense>
    </div>
  );
}
