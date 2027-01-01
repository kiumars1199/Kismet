// After paying, everyone landed on Account with one way on: "See today's bets" (independent read, Jan 1). Someone who met a plan's
// limit on a bet they were checking, opened Pricing from it and paid, had to find that bet again. The page they came to Pricing from is
// remembered for this tab when checkout opens (the tab survives the trip to Stripe and back), and the payment card's button returns there.
//  - Only when the browser lists this tab's earlier pages (the Navigation API, as the X on Pricing uses). Otherwise: as before.
//  - Never a page that is no place to return to after paying: Pricing, the sign-in pages, Account (they are on it), and home (the
//    button already goes there).
import type { Entry } from "./close-target";

export const PAID_RETURN_KEY = "kismet:paid-return";
/** Longer than any checkout takes; after that the button is the plain one again. */
export const PAID_RETURN_MS = 2 * 60 * 60_000;
const SKIP = [/^\/$/, /^\/pricing$/, /^\/onboarding(\/|$)/, /^\/auth(\/|$)/, /^\/(signup|login|reset-password|account)$/, /^\/api\//, /^\/e2e-/];

/** The page Pricing was opened from: the nearest earlier page of ours in this tab worth coming back to, as a path. null: none. */
export function cameFrom(entries: readonly Entry[], index: number, origin: string): string | null {
  for (let i = Math.min(index, entries.length) - 1; i >= 0; i--) {
    const e = entries[i]!;
    if (!e.url) return null;   // an entry the browser hides from us (another site): nothing before it is ours to guess
    let u: URL;
    try { u = new URL(e.url); } catch { return null; }
    if (u.origin !== origin) return null;
    if (SKIP.some((r) => r.test(u.pathname))) continue;
    const to = u.pathname + u.search;
    return to.length <= 600 ? to : null;
  }
  return null;
}

type Nav = { entries(): Entry[]; currentEntry: { index: number } | null };

/** Called as checkout opens. Writes the page to come back to, or clears an older one (a second checkout from Pricing opened directly). */
export function rememberPaidReturn(now = Date.now()): void {
  try {
    const nav = (window as unknown as { navigation?: Nav }).navigation;
    const to = nav?.currentEntry && typeof nav.entries === "function" ? cameFrom(nav.entries(), nav.currentEntry.index, window.location.origin) : null;
    if (to) window.sessionStorage.setItem(PAID_RETURN_KEY, JSON.stringify({ to, at: now }));
    else window.sessionStorage.removeItem(PAID_RETURN_KEY);
  } catch { /* storage off, or a browser that won't say: the plain button */ }
}

/** The page to return to after paying, or null. Read, not taken: the payment card can be drawn more than once (the page reloads itself
 *  once when Stripe's confirmation comes late). */
export function paidReturn(now = Date.now()): string | null {
  try {
    const w = JSON.parse(window.sessionStorage.getItem(PAID_RETURN_KEY) ?? "null") as { to?: unknown; at?: unknown } | null;
    if (!w || typeof w.to !== "string" || typeof w.at !== "number") return null;
    if (now < w.at || now - w.at > PAID_RETURN_MS) { window.sessionStorage.removeItem(PAID_RETURN_KEY); return null; }
    // our own page and nothing else: "/x", never "//host", a backslash or a control character
    const to = w.to;
    if (!/^\/[^/\\]/.test(to) || /[\u0000-\u001f\\]/.test(to) || to.length > 600) return null;
    if (SKIP.some((r) => r.test(to.split("?")[0]!))) return null;
    return to;
  } catch { return null; }
}
