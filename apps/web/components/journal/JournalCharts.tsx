"use client";
// The two charts of My bets. Their own file, loaded only once "More" is opened with a settled bet: the chart library is about 300 kB of script,
// and My bets is fetched ahead from Today, so every visit used to pay for it (Dec 23).
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { card } from "@/components/kit";
import { byTopic, cumulative } from "@/lib/journal";
import { money } from "@/lib/format";
import type { JournalEntry } from "@/lib/repo/types";

const axis = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--text)" }, labelStyle: { color: "var(--muted)" } };

/** $0 is always on the scale: with one topic, or only losses, it ran from −$9,982 to −$9,978 and a loss was a bar to the right (Dec 30). */
const withZero = (xs: number[]): [number | "auto", number | "auto"] => (xs.every((x) => x >= 0) ? [0, "auto"] : xs.every((x) => x <= 0) ? ["auto", 0] : ["auto", "auto"]);

export function JournalCharts({ rows }: { rows: JournalEntry[] }) {
  const series = useMemo(() => cumulative(rows), [rows]);
  // wide enough for its own figures: "−$10,500" lost its minus sign (Dec 30)
  const left = 8 + 8 * Math.max(6, ...series.map((p) => money(p.pnl).length + 1));
  const topics = useMemo(() => byTopic(rows), [rows]);
  return (
    <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
      <figure className={`${card} p-5`}>
        <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-semibold">Profit over time</span>
        </figcaption>
        <div className="mt-3 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="n" {...axis} tickFormatter={(n) => `#${n}`} />
              <YAxis {...axis} width={left} tickFormatter={(v: number) => money(v)} />
              <Tooltip {...tip} labelFormatter={(n) => `After bet #${n}`} formatter={(v) => [money(Number(v), true), "Profit"]} />
              <Line type="linear" dataKey="pnl" stroke="var(--accent)" strokeWidth={2.5} dot={series.length < 30} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </figure>
      <figure className={`${card} p-5`}>
        <figcaption className="font-semibold">Profit by topic</figcaption>
        <div className="mt-3" style={{ height: Math.max(120, topics.length * 34 + 24) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topics} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }}>
              <XAxis type="number" {...axis} domain={withZero(topics.map((t) => t.pnl))} tickFormatter={(v: number) => money(v)} />
              <YAxis type="category" dataKey="label" {...axis} width={110} />
              <Tooltip {...tip} cursor={{ fill: "var(--muted-bg)" }} formatter={(v) => [money(Number(v), true), "Profit"]} />
              <Bar dataKey="pnl" radius={4} isAnimationActive={false}>
                {topics.map((t) => <Cell key={t.topic} fill="var(--accent)" />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </figure>
    </div>
  );
}
