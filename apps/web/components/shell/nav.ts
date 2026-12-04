// Shell navigation, UI v2 (docs/design/ui-v2/README.md § Core rules): 4 tabs, the same on phones (bottom bar) and
// desktop (top bar). The old 9-item nav and the Kalshi page are gone (/kalshi redirects to /, next.config.ts).

export type TabIcon = "star" | "combo" | "check" | "ticket";

/** The 4 tabs. UI v2 routes: the home (LIST_NAME in lib/zeroPicks) is `/` (app/signed-in/best, by rewrite) and My bets is /bets;
 *  an old /bets?<bet params> link redirects to /?<same params> (middleware.ts). */
export const TABS: readonly { href: string; label: string; icon: TabIcon }[] = [
  { href: "/", label: "Most likely", icon: "star" },   // = LIST_NAME (lib/zeroPicks): no "Best bets" while nothing validates
  { href: "/combos", label: "Combos", icon: "combo" },
  { href: "/check", label: "Check", icon: "check" },
  { href: "/bets", label: "My bets", icon: "ticket" },
];

/** Signed out (T-276): the app needs an account, so the tab bar shows the sales pages and sign-up instead. */
export const SALES_TABS = [
  { href: "/about", label: "How it works" },
  { href: "/check", label: "Check" },   // public: a signed-out visitor can check a bet or a combo (T-wt3)
  { href: "/results", label: "Results" },
  { href: "/pricing", label: "Pricing" },
] as const;

/** Pages that lost their nav entry in v2 but still exist: the footer lists them, so none is orphaned. */
export const MORE_LINKS = [
  { href: "/results", label: "Results" },
  { href: "/markets", label: "All markets" },
  { href: "/watchlist", label: "My list" },
  { href: "/check/combo", label: "Check a combo" },
  { href: "/alerts", label: "Alerts" },
  { href: "/tools", label: "Tools" },
  { href: "/dashboards", label: "Dashboards" },
  { href: "/settings", label: "Settings" },
  { href: "/status", label: "Status" },
] as const;

/** The current page's item: an exact match, or a sub-page of it. /check is exact only (/check/combo is its own page).
 *  The home (/bets) is also current on `/`, which serves the same page signed in. */
export const isActive = (pathname: string, href: string) => {
  return pathname === href || (href !== "/check" && href !== "/" && pathname.startsWith(href + "/"));
};
