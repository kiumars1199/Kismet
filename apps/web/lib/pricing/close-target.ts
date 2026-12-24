// The X on the pricing page (Dec 24). It always went home (or to Account), so someone who opened Pricing from a bet they were
// checking lost that bet. When the browser can tell us this tab's own earlier pages, the X returns to the latest one that is a real
// place to return to. Pure, so it is tested without a browser.

export type Entry = { key: string; url: string | null };

/** Pages the X never returns to: Pricing itself (its #anchors add history entries) and the one-way steps of signing in. */
const SKIP = [/^\/pricing$/, /^\/onboarding(\/|$)/, /^\/auth(\/|$)/];

/** The history entry the X should go back to: the nearest earlier page of ours that isn't skipped. null = use the plain link. */
export function closeTarget(entries: readonly Entry[], index: number): Entry | null {
  for (let i = Math.min(index, entries.length) - 1; i >= 0; i--) {
    const e = entries[i]!;
    if (!e.url) return null;   // an entry the browser hides from us: don't guess past it
    let path: string;
    try { path = new URL(e.url).pathname; } catch { return null; }
    if (!SKIP.some((r) => r.test(path))) return e;
  }
  return null;
}
