import { OnboardingNudge } from "@/components/onboarding/OnboardingNudge";
import { BestBets } from "@/components/screener/BestBets";
import { BetsScrollRestore } from "@/components/screener/BetsScrollRestore";
import { firstPage } from "@/lib/data/respond";
import { getKalshiHomeStore, kalshiHomeOn, preloadKalshi } from "@/lib/data/kalshi-home";
import { getMe } from "@/lib/auth/server";
import { kalshiHomeDefault } from "@/lib/kalshiHome";
import { authEnabled, getUser } from "@/lib/auth/server";
import { HOME_DEFAULTS, ownsHome } from "@/lib/ice-home";
import { defaultPayoutRange } from "@/lib/payout-pref";
import { profilePayoutPref } from "@/lib/repo/server";
import { markFirstBetsVisit, nudgeOnServer } from "@/lib/activation";
import { isAdminEmail } from "@/lib/admin/core";
import { DEMO_MODE } from "@/lib/config";
import { StepTimer, instanceLine } from "@/lib/data/timing";
import { getStoreFor } from "@/lib/data/store";
import { freeView } from "@/lib/data/gate";
import { canBeta } from "@/lib/beta";
import { can } from "@/lib/entitlements";
import { after } from "next/server";

export const metadata = { title: { absolute: "Today · Kismet" }, description: "The open bets most likely to win at each payout, and where each chance comes from. Any single bet can lose." };

type Search = Record<string, string | string[] | undefined>;

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const params = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v[0]! : v]])));
  // UI v2: a bare Best bets (/) opens on the range the user's payout preference names (onboarding; the first range without one), highest
  // chance first, tier best. Decided here, so the first HTML is already that tab (no shift); the client applies the same range (BestBets homeRange).
  // Marc, Dec 10 ("refreshing takes 15-20 s"): each step of this page is timed; an admin sees it in the line under the sport chips
  const t = new StepTimer();
  // Speed: the steps that don't need each other run at the same time. Dec 11: the bet data is no longer loaded up front (its parse held up
  // a page the shared Kalshi list answers without it); a fresh server loads it after this page is sent, ready for the next request.
  // Dec 23: and the Kalshi bets, for this plan, so opening one of the cards doesn't wait for them.
  const [user, me] = await Promise.all([getUser(), getMe()]);
  after(async () => {
    try {
      preloadKalshi();
      const s = await getStoreFor(me.tier);
      if (canBeta(me, "kalshi")) await getKalshiHomeStore(can(me.tier, "exact_edge") ? s : freeView(s));
    } catch { /* the next request loads it */ }
  });
  t.mark("auth");
  const nudgeP = nudgeOnServer(user?.id ?? null, !authEnabled());   // never throws; awaited after the list
  const [kalshi, pref] = await Promise.all([
    kalshiHomeOn(me),   // K1: Kalshi data is on and loaded: the Kalshi / Polymarket switch exists
    user ? profilePayoutPref(user.id) : Promise.resolve(null),
  ]);
  t.mark("kalshi-on");
  const range = defaultPayoutRange(pref);
  const bare = new URLSearchParams(params);
  bare.set("bt", "1");   // the home always judges Best bets at the price its rows show (search, topics and by-payout too), as the client does
  let home = !ownsHome(params);
  let bareLanding = false;   // a saved-topics landing the server left without a range (see below)
  if (home) {
    params.set("x0", String(range.min));
    if (range.max !== undefined) params.set("x1", String(range.max));
    params.set("s", `${HOME_DEFAULTS.sort!.key}.${HOME_DEFAULTS.sort!.dir}`);
  }
  params.set("bt", "1");
  let initial = await firstPage(params, "flags", t);   // P6: page 1 ships with the HTML
  // The saved topics (onboarding's fav=1&t=…) open inside the payout-preference range too (Gate 2). When the topics have no best bet in
  // any range today, the landing is their own honest empty state / Free's whole-sample fallback, as before: no range, decided here so
  // the client agrees. Bets in another range only: the range stays, and its empty state points to the next range.
  if (home && initial && (params.has("fav") || params.has("t")) && (initial.main.total === 0 || initial.main.free_fallback)) {
    const all = await firstPage(bare, "flags", t);
    if (all && (all.main.total === 0 || all.main.free_fallback)) { home = false; bareLanding = true; initial = all; }
  }
  if (user) markFirstBetsVisit(user.id);   // T-276: admin activation count (first visit only)
  const nudge = await nudgeP;
  t.mark("nudge");
  const pageTiming = me.user && isAdminEmail(me.user, process.env.ADMIN_EMAILS, DEMO_MODE) ? { server: t.header(), instance: instanceLine() } : undefined;
  return (
    // min-h: the footer starts below the fold, so cards arriving after hydration don't shift it (CLS)
    <div className="mx-auto flex min-h-svh w-full max-w-[1400px] flex-col gap-4">
      <OnboardingNudge initial={nudge} />
      {/* no Suspense: the page is dynamic (searchParams), and a boundary here made React hold the reveal of the
          server-rendered cards for up to 300 ms, which Lighthouse counted as a late LCP */}
      <BestBets initial={initial} homeRange={{ min: range.min, max: range.max }} bareLanding={bareLanding} kalshi={kalshi} kalshiDefault={kalshi && kalshiHomeDefault()} pageTiming={pageTiming} />
      <BetsScrollRestore />
    </div>
  );
}
