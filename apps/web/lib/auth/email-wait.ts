// "Check your email", kept across a reload of the tab (Dec 27). The screen lived only in the form's memory: a pull to refresh, or the phone
// reloading the tab after a look at the mail app, came back to an empty sign-up form with nothing saying an email had been sent, and
// without "Send it again" or the address to check for a typo. The tab remembers that it is waiting, and for which address.
//  - sessionStorage: this tab only, gone when it closes. The address and which screen; never the password.
//  - brought back only on a reload or Back/Forward of the page, never on a fresh visit (someone who logged out and opened Log in again
//    must get the form), and only for as long as the emailed link works.
export const EMAIL_WAIT_KEY = "kismet:email-wait";
/** As long as the emailed link lasts ("expires in 15 minutes"). */
export const EMAIL_WAIT_MS = 15 * 60_000;
export type EmailWait = { state: "sent" | "confirm"; email: string; mode: string };

export function rememberEmailWait(w: EmailWait | null, now = Date.now()): void {
  try {
    if (w) window.sessionStorage.setItem(EMAIL_WAIT_KEY, JSON.stringify({ state: w.state, email: w.email, mode: w.mode, at: now }));
    else window.sessionStorage.removeItem(EMAIL_WAIT_KEY);
  } catch { /* storage off (private mode, blocked): the screen just isn't kept */ }
}

/** How this page load came about: "reload", "back_forward", "navigate"… ("" when the browser can't say). */
export function navigationKind(): string {
  try {
    return (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type ?? "";
  } catch { return ""; }
}

/** The wait this tab was showing, if this load is a reload of the same form and the link can still work. Anything else forgets it. */
export function recallEmailWait(mode: string, kind = navigationKind(), now = Date.now()): EmailWait | null {
  try {
    const raw = window.sessionStorage.getItem(EMAIL_WAIT_KEY);
    if (!raw) return null;
    const w = JSON.parse(raw) as Partial<EmailWait & { at: number }> | null;
    const ok = !!w && (w.state === "sent" || w.state === "confirm") && typeof w.email === "string" && w.email.includes("@") && w.email.length <= 320
      && w.mode === mode && typeof w.at === "number" && now >= w.at && now - w.at < EMAIL_WAIT_MS && (kind === "reload" || kind === "back_forward");
    if (!ok) { window.sessionStorage.removeItem(EMAIL_WAIT_KEY); return null; }
    return { state: w.state!, email: w.email!, mode };
  } catch { return null; }
}
