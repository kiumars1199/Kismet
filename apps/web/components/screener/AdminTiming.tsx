"use client";
// Marc, Dec 10 ("I press a filter and it takes 20-30 sec"): an admin-only line under the list saying how long the last list
// request took and where (lib/data/timing.ts). It renders nothing for everyone else: only an admin's responses carry the timing.
import { useSyncExternalStore } from "react";
import { timingStore } from "@/lib/api-core";

const LABEL: Record<string, string> = { auth: "sign-in", guard: "limits", data: "data load", kalshi: "Kalshi build", list: "list", prices: "Kalshi prices", rest: "other" };
const s = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;

/** "Admin · last list 22.1 s · server: data load 20.9 s, Kalshi build 0.3 s … · fresh server (up 2 s, request 1, 900 MB)". */
export function timingLine(t: { ms: number; server: string; instance: string }): string {
  const steps = t.server.split(",").map((x) => /^\s*([\w-]+);dur=([\d.]+)/.exec(x)).filter((m): m is RegExpExecArray => !!m)
    .map((m) => [m[1]!, Number(m[2])] as const);
  const total = steps.reduce((a, [, ms]) => a + ms, 0);
  const parts = steps.filter(([, ms]) => ms >= 5).map(([n, ms]) => `${LABEL[n] ?? n} ${s(ms)}`);
  const age = Number(/age=(\d+)s/.exec(t.instance)?.[1] ?? NaN), n = Number(/n=(\d+)/.exec(t.instance)?.[1] ?? NaN);
  const mb = /rss=(\d+)MB/.exec(t.instance)?.[1];
  const fresh = age < 60 || n <= 2 ? "fresh server" : "warm server";
  const inst = t.instance ? ` · ${fresh} (up ${age} s, request ${n}${mb ? `, ${mb} MB` : ""})` : "";
  return `Admin · last list ${s(t.ms)} · server ${s(total)}${parts.length ? `: ${parts.join(", ")}` : ""}${inst}`;
}

export function AdminTiming() {
  const t = useSyncExternalStore(timingStore.subscribe, timingStore.get, () => null);
  if (!t) return null;
  return <p data-testid="admin-timing" className="text-xs text-muted">{timingLine(t)}</p>;
}
