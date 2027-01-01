"use client";
// The one Menu (Dec 8): a button at the top right of the header, signed in only. It opens a small panel with every page that is no
// tab (nav.ts MENU_LINKS) and Log out. A disclosure, not an ARIA menu: plain links in a list, so Tab and screen readers work as
// on any page. Opening focuses the first link; Esc, a tap outside, a route change or tabbing out closes it (Esc returns focus to
// the button). The panel is absolutely positioned, so opening it moves nothing.
import { useBackCloses } from "@/lib/backCloses";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { pagePath } from "@/lib/pagePath";
import { useEffect, useId, useRef, useState } from "react";
import { LinkPending } from "./LinkPending";
import { MENU_LINKS } from "./nav";

/** Pages with little to load: fetched as soon as the menu is open, so the tap shows them at once. The rest load bet data or billing. */
const AHEAD = new Set(["/results", "/alerts", "/watchlist", "/settings", "/about", "/pricing", "/tools"]);

export function AccountMenu({ signOut = true }: { signOut?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const path = pagePath(usePathname());   // not the raw value: the ready-made /signup reads "/signed-out/signup" on the server (lib/pagePath.ts)

  // Not on the first run: that comes a moment after the page is live, and closed the menu of a tap made while it loaded (EarlyTaps, Dec 31)
  const at = useRef(path);
  useEffect(() => { if (at.current !== path) { at.current = path; setOpen(false); } }, [path]);
  useBackCloses(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("a,button")?.focus();
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);

  const row = "flex min-h-11 w-full items-center justify-between gap-3 rounded-input px-3 text-left text-[15px] font-medium text-text hover:bg-raised focus-visible:bg-raised";
  return (
    <div ref={box} className="relative flex-none" onBlur={(e) => { if (open && !box.current?.contains(e.relatedTarget as Node | null) && e.relatedTarget) setOpen(false); }}>
      <button ref={button} type="button" aria-label="Menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}
        className={`flex size-11 items-center justify-center rounded-button hover:bg-surface ${open ? "text-accent" : "text-text"}`}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      <div id={id} ref={panel} hidden={!open} data-testid="account-menu"
        className="fixed inset-x-3 top-[68px] z-50 max-h-[calc(100dvh-88px)] overflow-y-auto rounded-card border border-border bg-surface p-2 shadow-lg min-[480px]:absolute min-[480px]:inset-x-auto min-[480px]:right-0 min-[480px]:top-12 min-[480px]:w-[280px] min-[480px]:max-h-[calc(100dvh-80px)] md:top-12 sideways:w-[600px]">
        <nav aria-label="Menu">
          {/* a phone held sideways: the list ended exactly at Dashboards, as if there were no more (Dec 30) */}
          <ul className="flex flex-col sideways:grid sideways:grid-flow-col sideways:grid-cols-2 sideways:grid-rows-6">
            {MENU_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} onClick={() => setOpen(false)} prefetch={AHEAD.has(l.href) ? true : undefined} className={row} aria-current={path === l.href ? "page" : undefined}>
                  <span>{l.label}</span>
                  <LinkPending late />
                  {l.hint && <span className="text-[13px] font-normal text-muted">{l.hint}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {signOut && (
          <form method="post" action="/api/auth/signout" className="mt-1 border-t border-border pt-1">
            <button type="submit" className={`${row} text-muted`}>Log out</button>
          </form>
        )}
      </div>
    </div>
  );
}
