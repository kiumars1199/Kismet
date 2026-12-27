"use client";
// The pricing page's X. A plain link (home, or Account when signed in) that works without scripts. With scripts, in a browser that
// lists this tab's earlier pages (the Navigation API), it goes back to where the visitor came from instead: the bet they were
// checking, Today, a bet's page. Coming back from Stripe, or opening Pricing directly, there is no earlier page of ours: the link stands.
import Link from "next/link";
import type { MouseEvent } from "react";
import { closeTarget, type Entry } from "@/lib/pricing/close-target";

type Nav = { entries(): Entry[]; currentEntry: { index: number } | null; traverseTo(key: string): unknown };

export function PricingClose({ href }: { href: string }) {
  function back(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const nav = (window as unknown as { navigation?: Nav }).navigation;
    if (!nav?.currentEntry || typeof nav.entries !== "function" || typeof nav.traverseTo !== "function") return;
    let target: Entry | null = null;
    try { target = closeTarget(nav.entries(), nav.currentEntry.index); } catch { return; }
    if (!target) return;
    e.preventDefault();
    try { void Promise.resolve(nav.traverseTo(target.key)).catch(() => { window.location.assign(href); }); } catch { window.location.assign(href); }
  }
  return (
    <Link href={href} prefetch={false} onClick={back} aria-label="Close" /* Dec 27, wide screens: the X sat at the right end of the header's text column, which is the middle of the page. There it goes to the page's own top right corner (the page's <article> is the positioned box). Phones: unchanged. */
      className="-mr-2 inline-flex h-11 w-11 items-center justify-center self-end rounded-full text-muted hover:text-text md:absolute md:right-0 md:top-0 md:mr-0">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </Link>
  );
}
