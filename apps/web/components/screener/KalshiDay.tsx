"use client";
// The day a Kalshi bet closes ("Today", "Sat", "Dec 9") in the viewer's own time zone. The only client part of a Kalshi row.
import { Pending, useNow, useZone } from "@/components/clock";

export function useDay(closesAt: number | null | undefined) {
  const now = useNow();
  const { zone, known } = useZone();
  if (closesAt == null) return null;
  const z = known ? zone : "UTC";
  const ymd = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: z });
  const at = closesAt * 1000;
  const label = ymd(at) === ymd(now) ? "Today"
    : at - now < 6 * 86_400_000 ? new Date(at).toLocaleDateString("en-US", { weekday: "short", timeZone: z })
    : new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: z });
  return known ? label : <Pending text={label} />;
}

export function KalshiDay({ closesAt }: { closesAt: number | null | undefined }) {
  return <>{useDay(closesAt)}</>;
}
