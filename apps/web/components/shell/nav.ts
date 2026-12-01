// Shell navigation, UI v2 (docs/design/ui-v2/README.md § Core rules): 4 tabs, the same on phones (bottom bar) and
// desktop (top bar). The old 9-item nav and the Kalshi page are gone (/kalshi redirects to /, next.config.ts).

export type TabIcon = "star" | "combo" | "check" | "ticket";

/** The 4 tabs. Best bets is `/` (signed in, middleware rewrites it to the Best bets page). My bets is still /journal
 *  until the My bets screen moves to /bets (T-ui6). */
export const TABS: readonly { href: string; label: string; icon: TabIcon }[] = [
  { href: "/", label: "Best bets", icon: "star" },
  { href: "/combos", label: "Combos", icon: "combo" },
  { href: "/check", label: "Check", icon: "check" },
  { href: "/journal", label: "My bets", icon: "ticket" },
];

/** Signed out (T-276): the app needs an account, so the tab bar shows the sales pages and sign-up instead. */
export const SALES_TABS = [
  { href: "/about", label: "How it works" },
  { href: "/track-record", label: "Results" },
  { href: "/pricing", label: "Pricing" },
] as const;

/** Pages that lost their nav entry in v2 but still exist: the footer lists them, so none is orphaned. */
export const MORE_LINKS = [
  { href: "/track-record", label: "Results" },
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
 *  Best bets (`/`) is also current on /bets, the page `/` serves. */
export const isActive = (pathname: string, href: string) => {
  if (href === "/") return pathname === "/" || pathname === "/bets";
  return pathname === href || (href !== "/check" && pathname.startsWith(href + "/")) || (href === "/bets" && pathname === "/");
};
