// Live (overhaul step 8, owner Dec 8): games already in progress, with Kalshi's price right now. Pro and Premium only, enforced here and in
// /api/live. Free gets one small card and no price. Signed out never reaches it (account wall, lib/auth/public-paths.ts APP_PAGES).
import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pausedResponse } from "@/lib/account/pause";
import { getMe } from "@/lib/auth/server";
import { can } from "@/lib/entitlements";
import { liveOn, liveSnapshot } from "@/lib/data/live";
import { LIVE_LABEL } from "@/lib/live";
import { LiveBoard } from "./LiveBoard";

export const metadata = { title: "Live", description: "Games in progress: Kalshi's price right now.", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  const me = await getMe();
  const pro = can(me.tier, "live_data");
  if (pro && !liveOn(me)) notFound();
  const initial = pro && !pausedResponse(me) ? await liveSnapshot().catch(() => undefined) : undefined;
  return (
    <div className="mx-auto grid w-full max-w-[760px] grid-cols-1 gap-4">
      <div>
        <h1 className="font-[family-name:var(--font-inter-tight),Inter,sans-serif] text-[30px] font-extrabold leading-tight tracking-[-0.02em]">Live</h1>
        {pro && <p data-testid="live-label" className="mt-1 text-[15px] text-muted">{LIVE_LABEL}</p>}
      </div>
      {pro ? (
        <LiveBoard initial={initial} />
      ) : (
        <div data-testid="live-upgrade" className="flex flex-col items-start gap-3 rounded-[18px] border border-border bg-surface p-4">
          <p className="text-[17px] font-semibold text-text">Live bets are on Pro</p>
          <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">See plans<LinkPending late /></Link>
        </div>
      )}
    </div>
  );
}
