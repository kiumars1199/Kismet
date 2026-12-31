"use client";

// A bet page's two small line charts, drawn by hand: Recharts was 370 KB fetched and started on every bet opened, for one line,
// and held a slow phone up for half a second (Dec 31). My bets, Results and dashboards keep Recharts.
import { useState, type PointerEvent } from "react";

export type Point = { x: number; y: number };
/** The nearest point to x; the points are in order. */
export const nearest = (pts: Point[], x: number): Point => pts.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));

/** y runs 0 to 1. `lines[0]` is the one a finger or the mouse reads; `tip` says what is there. The holder gives the height, and the words for a screen reader. */
export function PlainChart({ lines, from, to, ticks, yTick, tip, dot }: {
  lines: { pts: Point[]; stroke: string; dashed?: boolean }[]; from: number; to: number; ticks: { x: number; label: string }[]; yTick: (y: number) => string; tip: (p: Point) => string[]; dot?: Point;
}) {
  const [at, setAt] = useState<Point | null>(null);
  const px = (x: number) => (to > from ? ((x - from) / (to - from)) * 100 : 50), py = (y: number) => (1 - y) * 100;
  const read = (e: PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    if (b.width) setAt(nearest(lines[0]!.pts, from + (to - from) * Math.min(1, Math.max(0, (e.clientX - b.left) / b.width))));
  };
  const place = (p: Point) => ({ left: `${px(p.x)}%`, top: `${py(p.y)}%` });
  return (
    <div className="grid h-full grid-cols-[34px_1fr] grid-rows-[1fr_20px] pr-2 pt-2 text-[11px] text-muted">
      <div className="relative">
        {[1, 0.5, 0].map((y) => <span key={y} className="absolute right-1.5 -translate-y-1/2" style={{ top: `${py(y)}%` }}>{yTick(y)}</span>)}
      </div>
      {/* pan-y: a finger moved along the line reads it, one moved up or down still scrolls the page */}
      <div className="relative touch-pan-y" data-testid="plot" onPointerDown={read} onPointerMove={read} onPointerLeave={(e) => { if (e.pointerType === "mouse") setAt(null); }} onPointerCancel={() => setAt(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible">
          {[0, 50, 100].map((y) => <line key={y} x1={0} x2={100} y1={y} y2={y} stroke="var(--border)" vectorEffect="non-scaling-stroke" />)}
          {[...lines].reverse().map((l) => (
            <polyline key={l.stroke} data-testid={l === lines[0] ? "chart-line" : undefined} points={l.pts.map((p) => `${px(p.x).toFixed(2)},${py(p.y).toFixed(2)}`).join(" ")} fill="none" stroke={l.stroke}
              strokeWidth={l.dashed ? 1 : 2} strokeDasharray={l.dashed ? "4 4" : undefined} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {dot && <span className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg bg-accent-soft" style={place(dot)} />}
        {at && (
          <>
            <span className="absolute inset-y-0 w-px bg-border" style={{ left: `${px(at.x)}%` }} />
            <span className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text" style={place(at)} />
            <span data-testid="chart-tip" className={`pointer-events-none absolute z-10 flex w-max flex-col rounded-xl border border-border bg-raised px-2.5 py-1.5 text-xs text-text ${px(at.x) > 50 ? "right-0" : "left-0"} ${at.y > 0.5 ? "bottom-2" : "top-0"}`}
              style={px(at.x) > 50 ? { right: `${102 - px(at.x)}%` } : { left: `${px(at.x) + 2}%` }}>
              {tip(at).map((t) => <span key={t}>{t}</span>)}
            </span>
          </>
        )}
      </div>
      <div className="relative col-start-2">
        {ticks.map((t) => {
          const x = px(t.x);   // the first and last labels stay inside the chart
          return <span key={t.x} className={`absolute bottom-0 whitespace-nowrap ${x < 5 ? "" : x > 95 ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: `${x}%` }}>{t.label}</span>;
        })}
      </div>
    </div>
  );
}
