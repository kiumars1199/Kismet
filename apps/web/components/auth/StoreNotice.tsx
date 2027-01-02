"use client";
// What a list of the account's own rows says instead of "none yet" while they load, or when they could not be loaded (Dec 23).
import { btn } from "@/components/kit";
import { useStoreState } from "@/lib/repo/hooks";

/** `what`: "your bets", "your list". Renders nothing once the rows are there: the caller then shows its own empty state. */
export function StoreNotice({ what, className = "" }: { what: string; className?: string }) {
  const state = useStoreState();
  if (state === "ready") return null;
  if (state === "loading") return <p role="status" aria-busy="true" className={`py-3 text-[15px] text-muted ${className}`}>Loading {what}…</p>;
  return (
    <div role="alert" data-testid="store-failed" className={`flex flex-col items-start gap-3 py-3 ${className}`}>
      <p className="text-[15px] text-text">We couldn&apos;t load {what}. Nothing is lost: it&apos;s saved in your account.</p>
      <button type="button" className={`${btn} min-h-11`} onClick={() => window.location.reload()}>Try again</button>
    </div>
  );
}
