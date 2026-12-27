"use client";
// The lines of the "How often bets won, by price" box (panels.tsx). Its own file, so the chart library is only downloaded for that box.
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function CurveLines({ data }: { data: { price: number; won: number; fair: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="price" stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} />
        <YAxis stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
        <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12 }} labelFormatter={(v) => `Priced at ${v}%`} formatter={(v, k) => [`${v}%`, k === "won" ? "Won before" : "Market says"]} />
        <Line dataKey="fair" stroke="var(--market-bar)" strokeDasharray="5 4" dot={false} isAnimationActive={false} />
        <Line dataKey="won" stroke="var(--accent)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
