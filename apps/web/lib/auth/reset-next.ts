// Where someone was headed when they tapped "Forgot password?" (Dec 28). Log in keeps that place (/login?next=...), but the reset did not:
// after "Password changed" the only way on was "Go to Today", so a bet opened from a link had to be found again.
//
// Kept in this browser only, for as long as a reset link lasts and a little more. The reset email and its link are unchanged (the link
// has to match what the account service allows, so nothing is added to it). The new-password page only works in the browser that
// asked for the link, which is where this note is.
export const RESET_NEXT_KEY = "kismet:reset-next";
export const RESET_NEXT_MS = 20 * 60_000;

/** A page of this site worth going back to: not another site, and not a sign-in page. */
export function resetNextOk(next: unknown): next is string {
  return typeof next === "string" && next.length <= 2_000 && /^\/(?![/\\])/.test(next) && !/[\\\u0000-\u001f]/.test(next)
    && next !== "/" && !/^\/(login|signup|reset-password|auth|onboarding)(\/|\?|#|$)/.test(next);
}

export function keepResetNext(next: string, now = Date.now()): void {
  try {
    if (resetNextOk(next)) window.localStorage.setItem(RESET_NEXT_KEY, JSON.stringify({ next, at: now }));
    else window.localStorage.removeItem(RESET_NEXT_KEY);
  } catch { /* storage off: Today, as before */ }
}

/** Read once: the note is gone afterwards. */
export function takeResetNext(now = Date.now()): string | null {
  try {
    const raw = window.localStorage.getItem(RESET_NEXT_KEY);
    window.localStorage.removeItem(RESET_NEXT_KEY);
    const v = raw ? (JSON.parse(raw) as { next?: unknown; at?: unknown }) : null;
    if (!v || typeof v.at !== "number" || now - v.at > RESET_NEXT_MS || now < v.at) return null;
    return resetNextOk(v.next) ? v.next : null;
  } catch { return null; }
}
