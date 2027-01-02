"use client";
// A weather event's chart: each temperature range, the market's price against how often similar ranges won. Its own file so the chart library
// (about 300 kB of script) loads only when an event has one (EventView).
import { Bar, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { pct } from "@/lib/format";

export function BucketChart({ data }: { data: { b: string; says: number; won: number }[] }) {
  return (
    <figure className="m-0 rounded-card border border-border bg-surface p-4">
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-sans text-sm font-semibold">Each temperature range: market&apos;s odds vs how often it won before</span>
        <span className="flex gap-4 text-xs text-muted">
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-market-bar" />Market says</span>
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-4 bg-accent" />Won before</span>
        </span>
      </figcaption>
      <div className="h-[220px] w-full" role="img" aria-label={`Chart of ${data.length} temperature ranges: market price vs how often similar ranges won.`}>
        <ComposedChart responsive style={{ width: "100%", height: "100%" }} data={data} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="b" stroke="var(--muted)" tick={{ fontSize: 11 }} tickLine={false} interval="preserveStartEnd" />
          <YAxis domain={[0, 1]} ticks={[0, 0.5, 1]} tickFormatter={(v: number) => pct(v)} stroke="var(--muted)" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{ background: "var(--raised)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
            formatter={(v, name) => [pct(Number(v)), name === "won" ? "Won before" : "Market says"]}
          />
          <Bar dataKey="says" fill="var(--market-bar)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Line dataKey="won" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3, fill: "var(--accent)" }} isAnimationActive={false} />
        </ComposedChart>
      </div>
    </figure>
  );
}
