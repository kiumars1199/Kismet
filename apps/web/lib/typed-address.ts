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
