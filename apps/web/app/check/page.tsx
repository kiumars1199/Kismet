// Bet checker (SPEC F1): paste a link or search, see our chance, the market's price, the payout, the edge and a 0–100 score.
// The answer depends only on market, side, price and stake, never on who is asking.
import { headers } from "next/headers";
import { after } from "next/server";
import { CheckClient } from "@/components/check/CheckClient";
import { CheckSwitch } from "@/components/check/CheckSwitch";
import { getMe } from "@/lib/auth/server";
import { checkWouldLimit } from "@/lib/check/limit";
import { isOpenIn } from "@/lib/check/open";
import { authEnabled } from "@/lib/auth/server";
import { getStoreFor } from "@/lib/data/store";
import { hasSessionCookie } from "@/lib/zone-server";

export const metadata = { title: "Check a bet", description: "Paste a Kalshi or Polymarket link, or type a team, and see the bet's chance, its price and what it pays.", alternates: { canonical: "/check" } };

type Search = Record<string, string | string[] | undefined>;

/** false, or who met the limit: "out" for a signed-out visitor (their card offers a free account, and says so from its first paint:
 *  it was drawn with "See plans" alone and changed under the thumb when the browser learned who was asking), "in" for an account. */
async function limitedNow(m: string, side: 0 | 1): Promise<false | "in" | "out"> {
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
    if (!market || !isOpenIn(market, store) || !market.sides.some((x) => x.side_index === side)) return false;   // the API answers with a note, not the limit
    return authEnabled() && !me.user ? "out" : "in";   // as the browser reads /api/me: sign-in is on (never in the demo) and nobody is signed in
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
  // No session cookie and sign-in on: nobody is signed in, known before the browser has asked (the header's own rule, app/layout.tsx).
  // Kalshi rows say "Opens after a free sign-up" from their first paint, instead of growing a line once /api/me has answered.
  const noSession = authEnabled() && !(await hasSessionCookie());
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5">
      <div>
        <h1 className="font-heading text-[30px] font-extrabold leading-tight">Check a bet</h1>
        <p className="mt-1 text-[15px] leading-normal text-muted">Paste a Kalshi or Polymarket link, or search. We&apos;ll show its chance, its price and what it pays.</p>
        <CheckSwitch on="bet" />
      </div>
      {/* no <Suspense>: everything is loaded already, and React would send its placeholder first and this in a late <template>: the page jumped (Dec 24) */}
      <CheckClient limitedNow={!!limited} limitedOut={limited === "out"} noSession={noSession} openedFind={!m && typeof sp.find === "string" ? sp.find.slice(0, 2_000) : ""} />
    </div>
  );
}
