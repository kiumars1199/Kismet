"use client";
// What the calculators on /tools share: the fee picker and the input and result blocks.
import type { ReactNode } from "react";
import { card, input } from "@/components/kit";
import { FEE_RATE } from "@/lib/execution";

/** Kalshi first (the main venue): 7% x price x (1 - price) on nearly every market, whatever the topic (lib/kalshiHome.ts kalshiFee). Then Polymarket's rate by topic. */
export const KALSHI_FEE = "0.07:kalshi";
const FEE_OPTIONS = [{ value: KALSHI_FEE, label: "Kalshi · 7%", rate: 0.07 },
  ...Object.entries(FEE_RATE).map(([k, r]) => ({ value: String(r) + ":" + k, label: `Polymarket ${k} · ${+(r * 100).toFixed(1)}%`, rate: r }))];

export function FeeSelect({ id, value, onChange, allowNone }: { id: string; value: string; onChange: (v: string) => void; allowNone?: boolean }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={input}>
      {allowNone && <option value="0:none">No fee</option>}
      {FEE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
export const rateOf = (v: string) => Number(v.split(":")[0]);

export function Layout({ inputs, result }: { inputs: ReactNode; result: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className={`${card} flex flex-col gap-4 p-5`}>{inputs}</div>
      <div className="flex flex-col gap-4">{result}</div>
    </div>
  );
}

export function Headline({ label, value, sub, testId }: { label: string; value: string; sub?: ReactNode; testId?: string }) {
  return (
    <div className="rounded-inner border border-accent-border bg-accent-bg p-5">
      <div className="text-[13px] text-accent-softer">{label}</div>
      <div data-testid={testId} className="mt-1 font-heading text-[42px] font-bold leading-[1.05] tracking-[-0.02em] text-accent-soft tabular-nums wrap-anywhere">{value}</div>
      {sub && <div className="mt-1 text-[13px] text-accent-soft wrap-anywhere">{sub}</div>}
    </div>
  );
}

export function Lines({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className={`${card} divide-y divide-border px-5`}>
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between gap-4 py-3 text-sm">
          <dt className="text-muted">{k}</dt><dd className="min-w-0 text-right font-medium tabular-nums wrap-anywhere">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
