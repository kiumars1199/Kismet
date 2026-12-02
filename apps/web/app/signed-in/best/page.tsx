import { OnboardingNudge } from "@/components/onboarding/OnboardingNudge";
import { BestBets } from "@/components/screener/BestBets";
import { BetsScrollRestore } from "@/components/screener/BetsScrollRestore";
import { firstPage } from "@/lib/data/respond";
import { authEnabled, getUser } from "@/lib/auth/server";
import { HOME_DEFAULTS, HOME_DEFAULT_KEYS } from "@/lib/ice-home";
import { defaultPayoutRange } from "@/lib/payout-pref";
import { profilePayoutPref } from "@/lib/repo/server";
import { markFirstBetsVisit, nudgeOnServer } from "@/lib/activation";

export const metadata = { title: { absolute: "Best bets · Kismet" }, description: "Bets that cost less than the win chance our history gives them, after the fee. Any single bet can lose." };

type Search = Record<string, string | string[] | undefined>;

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const params = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v[0]! : v]])));
  // UI v2: a bare Best bets (/) opens on the range the user's payout preference names (onboarding; the first range without one), highest
  // chance first, tier best. Decided here, so the first HTML is already that tab (no shift); the client applies the same range (BestBets homeRange).
  const user = await getUser();
  const range = defaultPayoutRange(user ? await profilePayoutPref(user.id) : null);
  if (!HOME_DEFAULT_KEYS.some((k) => params.has(k))) {
    params.set("x0", String(range.min));
    if (range.max !== undefined) params.set("x1", String(range.max));
    params.set("s", `${HOME_DEFAULTS.sort!.key}.${HOME_DEFAULTS.sort!.dir}`);
    params.set("bt", "1");   // Best bets stay Best bets inside a range
  }
  params.set("bt", "1");   // the home always judges Best bets at the price its rows show (search, topics and by-payout too), as the client does
  const initial = await firstPage(params, "flags");   // P6: page 1 ships with the HTML
  if (user) markFirstBetsVisit(user.id);   // T-276: admin activation count (first visit only)
  const nudge = await nudgeOnServer(user?.id ?? null, !authEnabled());
  return (
    // min-h: the footer starts below the fold, so cards arriving after hydration don't shift it (CLS)
    <div className="mx-auto flex min-h-svh w-full max-w-[1400px] flex-col gap-4">
      <OnboardingNudge initial={nudge} />
      {/* no Suspense: the page is dynamic (searchParams), and a boundary here made React hold the reveal of the
          server-rendered cards for up to 300 ms, which Lighthouse counted as a late LCP */}
      <BestBets initial={initial} homeRange={{ min: range.min, max: range.max }} />
      <BetsScrollRestore />
    </div>
  );
}
