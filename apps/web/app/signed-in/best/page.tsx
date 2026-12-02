import { OnboardingNudge } from "@/components/onboarding/OnboardingNudge";
import { BestBets } from "@/components/screener/BestBets";
import { BetsScrollRestore } from "@/components/screener/BetsScrollRestore";
import { firstPage } from "@/lib/data/respond";
import { authEnabled, getUser } from "@/lib/auth/server";
import { HOME_DEFAULTS, HOME_DEFAULT_KEYS } from "@/lib/ice-home";
import { markFirstBetsVisit, nudgeOnServer } from "@/lib/activation";

export const metadata = { title: { absolute: "Best bets · Kismet" }, description: "Bets that cost less than the win chance our history gives them, after the fee. Any single bet can lose." };

type Search = Record<string, string | string[] | undefined>;

export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const params = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v[0]! : v]])));
  // UI v2: a bare Best bets (/) opens on the first payout range, highest chance first, tier best (the client applies the same defaults, useScreener)
  if (!HOME_DEFAULT_KEYS.some((k) => params.has(k))) {
    params.set("x0", String(HOME_DEFAULTS.pays_min));
    params.set("x1", String(HOME_DEFAULTS.pays_max));
    params.set("s", `${HOME_DEFAULTS.sort!.key}.${HOME_DEFAULTS.sort!.dir}`);
    params.set("bt", "1");   // Best bets stay Best bets inside a range
  }
  const [initial, user] = await Promise.all([firstPage(params, "flags"), getUser()]);   // P6: page 1 + Closing soon ship with the HTML   // P6: page 1 + Closing soon ship with the HTML
  if (user) markFirstBetsVisit(user.id);   // T-276: admin activation count (first visit only)
  const nudge = await nudgeOnServer(user?.id ?? null, !authEnabled());
  return (
    // min-h: the footer starts below the fold, so cards arriving after hydration don't shift it (CLS)
    <div className="mx-auto flex min-h-svh w-full max-w-[1400px] flex-col gap-4">
      <OnboardingNudge initial={nudge} />
      {/* no Suspense: the page is dynamic (searchParams), and a boundary here made React hold the reveal of the
          server-rendered cards for up to 300 ms, which Lighthouse counted as a late LCP */}
      <BestBets initial={initial} />
      <BetsScrollRestore />
    </div>
  );
}
