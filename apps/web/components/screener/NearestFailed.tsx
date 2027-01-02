"use client";
// The closest open bets, when the request for them failed. It said "No game fits these filters at all right now": nobody had looked (Dec 25).
import { useBackOnline } from "@/lib/online";

export function NearestFailed({ onRetry }: { onRetry: () => void }) {
  useBackOnline(true, onRetry);
  return (
    <p role="status" data-testid="nearest-failed" className="px-1 text-sm text-muted">
      Couldn&apos;t load the closest open games. <button type="button" onClick={onRetry} className="-my-3 min-h-11 font-semibold text-accent-hover underline">Try again</button>
    </p>
  );
}
