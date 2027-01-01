"use client";
// The button on the emailed-link page (/auth/confirm). The link's code works once. A double tap sent the form twice: the second send
// replaced the first in the browser, found the code already used, and the person landed on "That link didn't work", signed out, with
// the link spent (Jan 1). The first tap sends; later ones do nothing, and the button says it is working. Without scripts it is the
// plain submit button it was.
import { useEffect, useRef, useState, type ReactNode } from "react";

export const SIGNING_IN = "Signing in…";
/** How long one send holds the button. A send that never leaves the page (offline: the phone shows its own notice and stays; or Stop
 *  is pressed) left it on "Signing in…" for good, with the link's code still unused and only a reload to bring it back (Jan 1, review).
 *  Long past any double tap; a real sign-in has left the page well before. */
export const HOLD_MS = 10_000;

export function SubmitOnce({ className, testId, children }: { className: string; testId?: string; children: ReactNode }) {
  const sent = useRef(false);
  const [busy, setBusy] = useState(false);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Back to this page from the browser's memory: the button works again (the code may be spent, and the next page says so)
  useEffect(() => {
    const again = (e: PageTransitionEvent) => { if (e.persisted) { sent.current = false; setBusy(false); } };
    addEventListener("pageshow", again);
    return () => { removeEventListener("pageshow", again); clearTimeout(release.current); };
  }, []);
  return (
    // aria-disabled, not disabled: a button disabled inside its own click does not send the form in every browser
    <button type="submit" data-testid={testId} aria-disabled={busy || undefined} className={`${className} ${busy ? "cursor-wait opacity-70" : ""}`}
      onClick={(e) => {
        if (sent.current) return e.preventDefault();
        const form = e.currentTarget.form;
        if (form && !form.checkValidity()) return;   // the browser points at the unticked box; nothing was sent
        sent.current = true;
        setBusy(true);
        clearTimeout(release.current);
        release.current = setTimeout(() => { sent.current = false; setBusy(false); }, HOLD_MS);
      }}>
      {busy ? SIGNING_IN : children}
    </button>
  );
}
