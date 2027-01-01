"use client";
// The button on the emailed-link page (/auth/confirm). The link's code works once. A double tap sent the form twice: the second send
// replaced the first in the browser, found the code already used, and the person landed on "That link didn't work", signed out, with
// the link spent (Jan 1). The first tap sends; later ones do nothing, and the button says it is working. Without scripts it is the
// plain submit button it was.
import { useEffect, useRef, useState, type ReactNode } from "react";

export const SIGNING_IN = "Signing in…";

export function SubmitOnce({ className, testId, children }: { className: string; testId?: string; children: ReactNode }) {
  const sent = useRef(false);
  const [busy, setBusy] = useState(false);
  // Back to this page from the browser's memory: the button works again (the code may be spent, and the next page says so)
  useEffect(() => {
    const again = (e: PageTransitionEvent) => { if (e.persisted) { sent.current = false; setBusy(false); } };
    addEventListener("pageshow", again);
    return () => removeEventListener("pageshow", again);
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
      }}>
      {busy ? SIGNING_IN : children}
    </button>
  );
}
