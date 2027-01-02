"use client";
// An explanation that opens on a tap. A `title` alone shows only under a mouse: on a phone the "i" by a bet's return did nothing (Dec 24).
// The browser's own popover: a tap anywhere else or Escape closes it, and it sits over the drawer.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

const W = 300, GAP = 6, EDGE = 12;

export function Tip({ text, label, className = "", children }: { text: string; label?: string; className?: string; children: ReactNode }) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null), pop = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);   // told a moment after it opens (the toggle event), so Escape asks the page itself: a quick one closed the bet too
  // it stays where it opened, so the page moving under it closes it
  useEffect(() => {
    if (!open) return;
    const close = () => pop.current?.hidePopover?.();
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [open]);
  const place = () => {
    const b = btn.current?.getBoundingClientRect(), p = pop.current;
    if (!b || !p) return;
    const w = Math.min(W, window.innerWidth - 2 * EDGE), low = b.bottom > window.innerHeight * 0.65;
    Object.assign(p.style, {
      width: `${w}px`, left: `${Math.max(EDGE, Math.min(b.left + b.width / 2 - w / 2, window.innerWidth - w - EDGE))}px`,
      top: low ? "auto" : `${b.bottom + GAP}px`, bottom: low ? `${window.innerHeight - b.top + GAP}px` : "auto",
    });
  };
  return (
    <>
      <button ref={btn} type="button" popoverTarget={id} aria-label={label} title={open ? undefined : text} className={className}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === "Escape" && pop.current?.matches(":popover-open")) { e.preventDefault(); e.stopPropagation(); pop.current.hidePopover(); } }}>{children}</button>
      <span ref={pop} id={id} popover="auto" data-testid="tip" onBeforeToggle={(e) => { if (e.newState === "open") place(); }} onToggle={(e) => setOpen(e.newState === "open")}
        className="fixed right-auto m-0 whitespace-normal rounded-input border border-accent-border bg-raised p-3 text-left font-sans text-[13px] font-normal leading-relaxed tracking-normal text-text shadow-lg">{text}</span>
    </>
  );
}
