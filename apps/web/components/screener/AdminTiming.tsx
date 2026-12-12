"use client";
// Marc, Dec 10 ("I press a filter and it takes 20-30 sec"): an admin-only line under the list saying how long the last list
// request took and where (lib/data/timing.ts). It renders nothing for everyone else: only an admin's responses carry the timing.
import { useEffect, useState, useSyncExternalStore } from "react";
import { timingStore } from "@/lib/api-core";

const LABEL: Record<string, string> = {
  auth: "sign-in", guard: "limits", data: "data load", kalshi: "Kalshi build", list: "list", prices: "Kalshi prices", rest: "other",
  "kalshi-on": "Kalshi + settings check", pref: "payout setting", budget: "row limit", nudge: "onboarding check",
};
/** The page's own server steps (app/signed-in/best/page.tsx), sent with the HTML for an admin only. */
export interface PageTiming { server: string; instance: string }
const s = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;

/** "Admin · last list 22.1 s · server: data load 20.9 s, Kalshi build 0.3 s … · fresh server (up 2 s, request 1, 900 MB)".
 *  `what` = "page load" for the page itself (ms = the browser's time to the first byte; null while unknown). */
export function timingLine(t: { ms: number | null; server: string; instance: string }, what = "last list"): string {
  const steps = t.server.split(",").map((x) => /^\s*([\w-]+);dur=([\d.]+)/.exec(x)).filter((m): m is RegExpExecArray => !!m)
    .map((m) => [m[1]!, Number(m[2])] as const);
  const total = steps.reduce((a, [, ms]) => a + ms, 0);
  const parts = steps.filter(([, ms]) => ms >= 5).map(([n, ms]) => `${LABEL[n] ?? n} ${s(ms)}`);
  const age = Number(/age=(\d+)s/.exec(t.instance)?.[1] ?? NaN), n = Number(/n=(\d+)/.exec(t.instance)?.[1] ?? NaN);
  const mb = /rss=(\d+)MB/.exec(t.instance)?.[1];
  const fresh = age < 60 || n <= 2 ? "fresh server" : "warm server";
  const inst = t.instance ? ` · ${fresh} (up ${age} s, request ${n}${mb ? `, ${mb} MB` : ""})` : "";
  const head = what === "last list" ? `last list ${s(t.ms ?? 0)}` : t.ms === null ? what : `${what}: first byte ${s(t.ms)}`;
  return `Admin · ${head} · server ${s(total)}${parts.length ? `: ${parts.join(", ")}` : ""}${inst}`;
}

/** The browser's time from the request to the first byte of this page (Navigation Timing), or null. */
function firstByteMs(): number | null {
  const nav = typeof performance !== "undefined" ? (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined) : undefined;
  return nav && nav.responseStart > 0 ? nav.responseStart - nav.startTime : null;
}

export function AdminTiming({ page }: { page?: PageTiming }) {
  const t = useSyncExternalStore(timingStore.subscribe, timingStore.get, () => null);
  const [ttfb, setTtfb] = useState<number | null>(null);
  useEffect(() => { if (page) setTtfb(firstByteMs()); }, [page]);   // browser only: the server render has no navigation entry
  if (!t && !page) return null;
  return (
    <div className="text-xs text-muted">
      {page && <p data-testid="admin-page-timing">{timingLine({ ms: ttfb, ...page }, "page load")}</p>}
      {t && <p data-testid="admin-timing">{timingLine(t)}</p>}
    </div>
  );
}
