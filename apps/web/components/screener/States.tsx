"use client";

import { SignedOutNote, isSignedOut } from "@/components/auth/SignedOutNote";
import { Ago } from "@/components/clock";
import Link from "next/link";
import { PENDING_PREFIX } from "@/lib/api";
import { freshness } from "@/lib/freshness";
import { isOffline, useBackOnline } from "@/lib/online";
import { Inbox } from "@/components/kit/icons";

/** Ice banner once the scan is past the "fresh" window (lib/freshness: 3 h, the same line the header pill changes at). Scans run
 *  REFRESH_WORDS, so with the engine host or the fallback running this never shows. When it
 *  does, the page drops its own "Scanned … ago" line so the age is said once on the page. */
export function StaleBanner({ scannedAt, compact = false }: { scannedAt?: number; compact?: boolean }) {
  if (!scannedAt || freshness(scannedAt) === "fresh") return null;
  return (
    compact
      // UI v2 home: one short line, so the rows stay in the first view
      ? <p role="status" suppressHydrationWarning className="rounded-input border border-accent-border bg-accent-bg px-3 py-2 text-[13px] text-accent-soft">
          Prices from <Ago at={scannedAt} />: check the live price before you bet.
        </p>
      : <p role="status" suppressHydrationWarning className="rounded-input border border-accent-border bg-accent-bg px-4 py-2.5 text-sm text-accent-soft">
          The last price scan was <Ago at={scannedAt} />, so these prices may have moved. Check the live price on the market before you bet.
        </p>
  );
}

/** Free has no delayed scan yet (right after a fresh scan, docs/15): an honest wait, not an error. */
export function PendingState({ line }: { line: string }) {
  return (
    <div role="status" className="flex flex-col items-start gap-3 rounded-card border border-border bg-surface p-6">
      <p className="font-semibold">New prices are on the way</p>
      <p className="max-w-prose text-sm text-muted">{line} Paid plans see live prices.</p>
      <Link href="/pricing" className="flex min-h-11 items-center rounded-input border border-border px-4 hover:border-accent-border">
        See plans
      </Link>
    </div>
  );
}

export function ErrorState({ onRetry, what = "markets", error }: { onRetry: () => void; what?: string; error?: string }) {
  const pending = !!error?.startsWith(PENDING_PREFIX);
  const out = isSignedOut(error);
  useBackOnline(!pending && !out, onRetry);
  if (pending) return <PendingState line={error!.slice(PENDING_PREFIX.length)} />;
  if (out) return <div className="rounded-card border border-border bg-surface p-6"><SignedOutNote /></div>;
  const offline = isOffline();
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-card border border-border bg-surface p-6">
      <p className="font-semibold">{offline ? "You're offline." : <>Couldn&apos;t load {what}.</>}</p>
      <p className="text-sm text-muted">{offline ? `Your ${what} will load as soon as you're connected again.` : "Check your connection and try again."}</p>
      <div className="flex gap-2">
        <button type="button" onClick={onRetry} className="min-h-11 rounded-input bg-accent px-4 font-semibold text-on-accent hover:bg-accent-hover">
          Try again
        </button>
        {!offline && <Link href="/status" className="flex min-h-11 items-center rounded-input border border-border px-4 hover:border-accent-border">
          Data status
        </Link>}
      </div>
    </div>
  );
}

/** P7: one empty state everywhere: an icon, what happened in one line, and a way out (reset, or a link elsewhere). */
export function EmptyState({ title, line, onReset, resetLabel = "Reset filters", link, tourTarget = false, compact = false }: {
  title: string; line: string; onReset?: () => void; resetLabel?: string; link?: { href: string; label: string };
  /** The first-run tour points here when the Best bets list is empty (components/onboarding/Tour.tsx). */
  tourTarget?: boolean;
  /** The page's h1 already says `title`: no icon and no second title, a tighter card (Best bets with nothing in the user's topics). */
  compact?: boolean;
}) {
  return (
    <div data-testid="empty-state" {...(tourTarget ? { "data-tour-empty": "" } : {})} className={`enter flex flex-col items-start rounded-card border border-dashed border-border ${compact ? "gap-2 px-4 py-3" : "gap-3 px-6 py-8"}`}>
      {!compact && <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-full bg-muted-bg text-muted"><Inbox size={20} /></span>}
      {!compact && <p className="font-semibold">{title}</p>}
      <p className="max-w-prose text-sm text-muted">{line}</p>
      {(onReset || link) && (
        <div className="flex flex-wrap items-center gap-2">
          {onReset && (
            <button type="button" onClick={onReset} className="min-h-11 rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">
              {resetLabel}
            </button>
          )}
          {link && <Link href={link.href} className="flex min-h-11 items-center rounded-input px-3 text-sm text-soft hover:bg-muted-bg hover:text-text">{link.label}</Link>}
        </div>
      )}
    </div>
  );
}
