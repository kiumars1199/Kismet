// An address typed with capitals (Dec 26). A phone capitalises the first letter typed, and people type what they heard: "/Pricing",
// "/Signup" and "/How-It-Works" all said "This page doesn't exist", while "/pricing" worked. They now lead to the page.
// Only for a page's own name or one of its short addresses (next.config.ts), and only when the address is letters and hyphens: an id,
// an invite code with digits, or a token is never touched (/m/…, /api/…, /auth/… are not in the list at all).
export const TYPED_PAGES = new Set([
  "about", "account", "alerts", "bets", "check", "combos", "contact", "dashboards", "disclaimer", "invite", "live", "login", "markets", "onboarding",
  "pricing", "privacy", "refunds", "results", "settings", "signup", "status", "terms", "tools", "watchlist",
  // the short addresses next.config.ts sends on
  "today", "home", "parlay", "parlays", "combo", "my-bets", "my-list", "all-bets", "how-it-works", "help", "faq", "learn", "support", "billing",
  "sign-in", "signin", "log-in", "sign-up", "register", "join", "plans", "prices", "price", "upgrade", "check-a-bet",
  "calculators", "calculator", "odds-calculator", "parlay-calculator", "check-a-parlay", "dashboard", "notifications", "record", "history", "privacy-policy", "terms-of-service", "tos",
  "refund", "refund-policy", "profile", "my-account",
]);

/** The same address in small letters when that is a page (or a short address for one), else null. */
export function lowerCased(path: string): string | null {
  const lower = path.toLowerCase();
  if (lower === path || !/^(\/[a-z-]+){1,2}\/?$/.test(lower)) return null;
  return TYPED_PAGES.has(lower.split("/")[1]!) ? lower : null;
}

/** A link that took the end of its sentence with it (Jan 2). Chat apps and mail make a link of "…kismetodds.com/m/6674492." or
 *  "(kismetodds.com/pricing)", full stop or bracket included, and the page said "This page doesn't exist" for a bet that is open.
 *  The same address without the trailing . , ; : ! ? ) when it is a page's name or a bet's or event's link, else null. No id, ticker or
 *  page name of ours ends in one of those. Only the path: a query is left as it is. */
export function withoutSentenceEnd(path: string): string | null {
  const cut = path.replace(/(?:[.,;:!?)]|%29)+$/i, "");
  if (cut === path || cut.length < 2 || cut.endsWith("/")) return null;
  const first = cut.split("/")[1]!.toLowerCase();
  return first === "m" || first === "event" || TYPED_PAGES.has(first) ? cut : null;
}

/** The same, when the link names a side: "…/m/6674492?side=1." carries the full stop in the query, so the page opened on the wrong
 *  side (review, Jan 2). The query with `side` tidied ("side=1"), else null. Only on a bet's link, and only the side: no other value is
 *  touched. */
export function sideWithoutSentenceEnd(path: string, search: URLSearchParams): URLSearchParams | null {
  if (!/^\/m\//i.test(path)) return null;
  const side = search.get("side");
  const m = side === null ? null : /^([01])[.,;:!?)]+$/.exec(side);
  if (!m) return null;
  const out = new URLSearchParams(search);
  out.set("side", m[1]!);
  return out;
}
