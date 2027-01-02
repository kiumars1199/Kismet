"use client";
// docs/19 P3, docs/OVERHAUL.md §B (T-302): on the Free plan, where the day's free list ends, one solid card with a
// lock and "Unlock N more bets" linking to /pricing. No blurred or faded fake cards: the server never sends the
// locked rows (lib/data/respond.ts freeFlagsPage), and the card says so plainly. It sits inline in the list, so it
// covers nothing and needs no close button (the T-291 #11 overlay it replaces did).
import Link from "next/link";
import { plural } from "@/lib/format";
import { track } from "@/lib/telemetry";
import { useMe } from "@/lib/me";

/** The line beside "Unlock N more bets". The trial is offered only to an account that hasn't had it (Dec 24: someone back on Free after their
 *  trial read "Pro, 7 days free" under Today every day, and checkout charges them at once: Plans.tsx trialOffered says the same). */
export const unlockLine = (trialed: boolean) => (trialed ? "See every bet in each range with Pro." : "See every bet in each range. Pro, 7 days free.");

/** `total`: every Best bet matching the filters (the real N, lib/data/counts.ts); `shown`: how many of the day's
 *  sample match them and are on the page; `daily`: the Free allowance per range (FREE_PER_RANGE). */
export function LockedBets({ total, shown, topic }: { total: number; shown: number; daily: number; topic?: string; desktop?: boolean }) {
  const me = useMe();
  const locked = total - shown;
  if (locked <= 0) return null;
  const none = shown === 0;   // none of today's free bets match: nothing to "unlock more" of, so offer the whole list
  const label = none ? "See it with Pro" : `Unlock ${plural(locked, "more bet", "more bets")}`;
  // none: the card is the first thing under the heading (first view), so on a phone it is compact: the lock sits beside the message, the
  // button is full width underneath (T-wt2d review: at 390 only 12 px of it showed above the tab bar).
  const msg = (
    <p data-testid="locked-message" className={`flex-1 leading-snug text-muted ${none ? "text-[13px] sm:leading-relaxed" : "text-[15px] font-medium text-text"}`}>
      {none
        ? topic
          ? `None of today's free bets are in ${topic}. Pro shows the ${plural(total, "bet")} in ${topic}, live.`
          : `None of today's free bets match these filters. Pro shows the ${plural(total, "bet")} that ${total === 1 ? "matches" : "match"}, live.`
        : unlockLine(!!me?.trialed)}
    </p>
  );
  const lock = (
    <span aria-hidden="true" className={`flex flex-none items-center justify-center rounded-full bg-accent-bg ${none ? "size-8 sm:size-11" : "size-11"}`}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
      </svg>
    </span>
  );
  if (!none) return (   // Today: one small row, the message and the button (the only upsell under the list)
    <section aria-label={label} data-testid="locked-bets" className="flex items-center gap-3 rounded-[18px] border border-accent-border bg-surface p-3.5 pl-4">
      {msg}
      <Link href="/pricing" onClick={() => track("upgrade_clicked", { source: "locked_bets" })} data-testid="unlock-all"
        className="flex min-h-11 flex-none items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        {label}
      </Link>
    </section>
  );
  return (
    <section aria-label={label} data-testid="locked-bets"
      className="flex flex-col items-start gap-2.5 rounded-xl border border-accent-border bg-surface p-4 shadow-sm shadow-black/20 sm:flex-row sm:items-center sm:gap-5 sm:p-5">
      <div className="flex items-start gap-3 sm:contents">{lock}{msg}</div>
      <Link href="/pricing" onClick={() => track("upgrade_clicked", { source: "locked_bets" })} data-testid="unlock-all"
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:w-auto">
        {label}
      </Link>
    </section>
  );
}
