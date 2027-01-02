"use client";
// With no connection, a tap on most links replaced Kismet with the browser's own "no internet" page (Dec 28): the page that was open, and
// anything typed into it (a half-filled sign-up), was gone, and coming back online did not bring it back. Seen on every signed-out page:
// the footer, Log in, the plan buttons, Check a bet. Now the tap keeps the page and one short line says why nothing opened.
//
// The same for the few forms the browser sends by itself (Continue with Google, Sign out).
//
// Only when the phone itself says it has no connection (navigator.onLine === false; "true" proves nothing, so nothing is held then).
// The same link tapped again while the line is up goes through, in case the phone is wrong about it.
import { useEffect, useRef, useState } from "react";

export const OFFLINE_TAP = "You're offline. Try that again when you're back online.";
const SHOWN_MS = 6_000;

/** The address a tap would open, or null when it opens nothing new over the network (a mark on this page, a file to save, mail, a phone number). */
export function opens(a: HTMLAnchorElement, at: Location = window.location): string | null {
  if (a.hasAttribute("download")) return null;
  let to: URL;
  try { to = new URL(a.href, at.href); } catch { return null; }
  if (to.protocol !== "http:" && to.protocol !== "https:") return null;
  if (to.origin === at.origin && to.pathname === at.pathname && to.search === at.search && to.hash) return null;   // a place on this page
  return to.href;
}

export function OfflineTap() {
  const [n, setN] = useState(0);            // 0: nothing showing
  const held = useRef<string | null>(null);   // the link the line is up for
  useEffect(() => {
    const on = (e: MouseEvent) => {
      if (navigator.onLine !== false) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      const to = a && opens(a);
      if (!to) return;
      if (held.current === to) { held.current = null; return; }   // tapped again: let it try
      e.preventDefault();
      e.stopPropagation();   // also the app's own handler on the link, which would start opening the page
      held.current = to;
      setN((k) => k + 1);
    };
    // The same for a form the browser itself sends (Continue with Google, the email link's Continue, Sign out): one that names where it
    // goes. A form the page sends for itself has no such address, and says "you're offline" in its own place.
    const send = (e: SubmitEvent) => {
      if (navigator.onLine !== false) return;
      const f = e.target instanceof HTMLFormElement ? e.target : null;
      const to = f?.getAttribute("action");
      if (!to) return;
      const key = `form:${to}`;
      if (held.current === key) { held.current = null; return; }
      e.preventDefault();
      e.stopPropagation();
      held.current = key;
      setN((k) => k + 1);
    };
    const back = () => { held.current = null; setN(0); };
    document.addEventListener("click", on, true);
    document.addEventListener("submit", send, true);
    window.addEventListener("online", back);
    return () => { document.removeEventListener("click", on, true); document.removeEventListener("submit", send, true); window.removeEventListener("online", back); };
  }, []);
  useEffect(() => {
    if (!n) return;
    const t = setTimeout(() => { held.current = null; setN(0); }, SHOWN_MS);
    return () => clearTimeout(t);
  }, [n]);
  if (!n) return null;
  return (
    // a popover: the top layer, so an open window (showModal) doesn't cover it; the key shows it again for each tap
    <p key={n} ref={(el) => { el?.showPopover?.(); }} popover="manual" role="alert" data-testid="offline-tap" className="fixed inset-x-4 bottom-auto my-0 top-[calc(env(safe-area-inset-top)+4.5rem)] z-[100] mx-auto w-fit max-w-md rounded-xl border border-warning/40 bg-raised px-4 py-3 text-sm text-warning shadow">
      {OFFLINE_TAP}
    </p>
  );
}
