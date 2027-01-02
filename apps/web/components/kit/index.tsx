"use client";
// Small UI kit for Lane D2 pages (settings, dashboards, My bets, tools, alerts). Tokens only (docs/06).
import { numberChars, typedNumber } from "@/lib/check/price";
import { useBackCloses } from "@/lib/backCloses";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { exactCount, formatCount } from "@/lib/format";

export { card, inner, input, btn, btnPrimary, btnGhost } from "./classes";
import { btn, card, input } from "./classes";
const label = "text-xs font-medium text-muted";

/** A count of bets, markets or events: short and rounded down ("9.6K"), exact on hover (docs/18 §4). */
export function Count({ n, className }: { n: number | null | undefined; className?: string }) {
  const short = formatCount(n);
  const exact = exactCount(n);
  return <span className={className} title={short === exact ? undefined : exact}>{short}</span>;
}

export function PageTitle({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className={`flex flex-wrap justify-between gap-4 ${sub ? "items-end" : "items-center"}`}>
      <div className="max-w-2xl">
        <h1 className="text-[28px] font-bold leading-[1.1] tracking-[-0.02em] md:text-[34px]">{title}</h1>
        {sub && <p className="mt-2 text-[15px] leading-relaxed text-muted">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/** Labelled form control. `hint` sits under the control. */
export function Field({ label: l, hint, children, className = "" }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className={label}>{l}</label>
      {children(id)}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

/** Pill radio group (chips per docs/06). */
export function Segmented<T extends string>({ value, options, onChange, label: l }: {
  value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={l} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={`min-h-11 rounded-full border px-4 text-[13px] ${on ? "border-accent-border bg-accent-bg text-accent-soft" : "border-border bg-input text-soft hover:text-text"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Tab strip; content is rendered by the caller. */
export function Tabs<T extends string>({ value, tabs, onChange, label: l }: {
  value: T; tabs: readonly { value: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="tablist" aria-label={l} className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <button
            key={t.value} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.value)}
            className={`-mb-px min-h-11 whitespace-nowrap border-b-2 px-4 text-sm ${on ? "border-accent font-medium text-text" : "border-transparent text-muted hover:text-text"}`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export function Switch({ checked, onChange, label: l }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={l} onClick={() => onChange(!checked)}
      className="group inline-flex h-11 w-14 flex-none items-center justify-center"   // §D (R2-8): 44 px hit area around the 48×28 track
    >
      <span className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors ${checked ? "border-accent bg-accent" : "border-border bg-muted-bg"}`}>
        <span className={`inline-block size-5 rounded-full bg-text transition-transform ${checked ? "translate-x-6 bg-on-accent" : "translate-x-1"}`} />
      </span>
    </button>
  );
}

/** Native <dialog> with a title and close button. Open while `open` is true. */
export function Dialog({ open, onClose: shut, title, children, locked = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; locked?: boolean }) {
  // locked: something that can't be taken back is on its way (Delete account, Jan 2). Close, Escape, Back and a tap outside wait for it:
  // shutting the window looked like calling it off, and its answer then had nowhere to show.
  const onClose = () => { if (!locked) shut(); };
  const ref = useRef<HTMLDialogElement>(null);
  const openedAt = useRef(-Infinity);
  useBackCloses(open, onClose);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      openedAt.current = performance.now();
      d.showModal();
      d.querySelector<HTMLElement>("[data-first]")?.focus();   // the browser starts on the first thing in the window, its Close button: React's autoFocus is over by then (Dec 29)
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      // A second Escape (or Back) shuts a window whatever the first was told (the browser allows one refusal): while locked it is opened
      // again at once, or its answer would land in a shut window that "open" could no longer reopen (review, Jan 2).
      ref={ref} aria-label={title} onClose={() => { if (locked && open) ref.current?.showModal(); else shut(); }} onCancel={(e) => { if (locked) e.preventDefault(); }}
      // a tap outside closes it, but not the second half of a double tap on the button that opened it: "+ Add a bet" tapped twice opened and shut at once (Dec 31)
      onClick={(e) => e.target === e.currentTarget && e.timeStamp - openedAt.current > 500 && onClose()}
      className="m-auto max-h-[90dvh] w-[min(560px,calc(100vw-24px))] overflow-y-auto rounded-card border border-border bg-surface p-0 text-text backdrop:bg-black/60"
    >
      {open && (
        <div className="flex flex-col gap-5 p-5 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">{title}</h2>
            <CloseButton onClick={onClose} />
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

function CloseButton({ onClick, label: l = "Close" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={l} className="flex size-11 flex-none items-center justify-center rounded-input bg-muted-bg text-muted hover:text-text">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  );
}

/** How big a stat's number is written: one with no space stays on one line, so a long one is smaller where the phone is narrower. "−$120,000" broke
 *  after its minus (under it, "$120,000" read as a profit) and "$1,300,000" ran out of its tile (Jan 1). Measured for two tiles across: "−$120,000"
 *  is 136 px at 26 px, and a tile has 160 on a 440 px phone, 135 at 390, 104 at 320. */
const statSize = (v: ReactNode) => {
  if (typeof v !== "string" || /\s/.test(v) || v.length < 8) return "text-[26px]";
  return `whitespace-nowrap ${v.length > 9 ? "text-[22px] max-[409px]:text-lg max-[359px]:text-base" : "text-[26px] max-[409px]:text-[22px] max-[359px]:text-lg"}`;
};

/** Small stat: label over a big number. `info` (an InfoTip) explains it on a tap. */
export function Stat({ label: l, value, tone, info }: { label: string; value: ReactNode; tone?: "pos" | "neg" | "accent"; info?: ReactNode }) {
  const color = tone === "pos" ? "text-positive" : tone === "neg" ? "text-negative" : tone === "accent" ? "text-accent" : "text-text";
  return (
    <div className={`${card} flex flex-col gap-1 px-4 py-3.5`}>
      <span className="flex items-center text-xs text-muted">{l}{info}</span>
      <span className={`font-heading ${statSize(value)} font-bold leading-tight tracking-[-0.02em] tabular-nums ${color}`}>{value}</span>
    </div>
  );
}

/** Number input that reports a finite number or null. While someone types, the box shows what they typed, whatever its owner makes of it:
 *  an owner that ignored an empty box (or put its own number in) gave the last digit straight back, so $100 changed to 25 became $125
 *  (Dec 25). Left empty, a `required` box goes back to the number it had. */
export function NumberInput({ id, value, onChange, min, placeholder, prefix, suffix, ariaLabel, required = false }: {
  id?: string; value: number | null; onChange: (v: number | null) => void; min?: number;
  placeholder?: string; prefix?: string; suffix?: string; ariaLabel?: string; required?: boolean;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const had = useRef(value), last = useRef(value), mine = useRef(false), fresh = useRef(false), box = useRef<HTMLInputElement>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- after every draw: a change of ours that left the number as it was must be forgotten too
  useLayoutEffect(() => {   // in the same step as it is drawn, so no key lands between. A number put in from outside while the box is in use (another choice was tapped) shows
    if (value !== last.current && !mine.current) { setTyped(null); fresh.current = true; }
    last.current = value; mine.current = false;
    if (!fresh.current || typed !== null) return;
    fresh.current = false;
    // selected, so what they type next replaces it: a price filled in at 63 under a thumb about to type 70 made 6370 (Dec 25)
    if (document.activeElement === box.current) box.current?.select();
  });
  return (
    <div className="relative flex items-center">
      {prefix && <span className="pointer-events-none absolute left-3 text-muted">{prefix}</span>}
      <input
        ref={box} id={id} type="text" inputMode="decimal" autoComplete="off" placeholder={placeholder} aria-label={ariaLabel}
        value={typed ?? value ?? ""} onFocus={() => { had.current = value; }}
        onChange={(e) => { const kept = numberChars(e.target.value, !(min !== undefined && min >= 0)), n = typedNumber(kept); mine.current = true; setTyped(kept); onChange(Number.isFinite(n) ? n : null); }}
        onBlur={(e) => { if (required && e.target.value === "" && had.current !== null) onChange(had.current); setTyped(null); }}
        className={`${input} tabular-nums ${prefix ? "pl-7" : ""} ${suffix ? "pr-9" : ""}`}
      />
      {suffix && <span className="pointer-events-none absolute right-3 text-muted">{suffix}</span>}
    </div>
  );
}

export const btnDanger = btn.replace("text-text", "text-negative").replace("hover:border-accent-border", "hover:border-negative");
