// Shell navigation (Dec 8 decision, docs/launch/decisions.md): signed in there are exactly 3 tabs, the same on phones (bottom
// bar) and desktop (top bar): Today, Parlay, My bets. Everything else (Results, Alerts, My list, All bets, Tools, Dashboards,
// Settings, How it works, Plan, Account, Log out) sits in the one Menu button in the header (MENU_LINKS, components/shell/AccountMenu).
// Signed out the bar is How it works, Pricing and Sign up. Check a bet (/check) and Check a combo (/check/combo) are no tabs:
// the Parlay page links to both, the Menu has Check a bet, and the footer lists them (MORE_LINKS). /kalshi redirects to / (next.config.ts).

export type TabIcon = "star" | "combo" | "check" | "ticket";

/** The 3 tabs. Routes: Today is `/` (the home list, app/signed-in/best by rewrite),
 *  Parlay is /combos and My bets is /bets; an old /bets?<bet params> link redirects to /?<same params> (middleware.ts). */
export const TABS: readonly { href: string; label: string; icon: TabIcon }[] = [
  { href: "/", label: "Today", icon: "star" },
  { href: "/combos", label: "Parlay", icon: "combo" },
  { href: "/bets", label: "My bets", icon: "ticket" },
];

/** Signed out (T-276, Dec 8): the app needs an account, so the bar shows two sales pages; Sign up is the third item (primary). */
export const SALES_TABS = [
  { href: "/about", label: "How it works" },
  { href: "/pricing", label: "Pricing" },
] as const;

/** The one Menu (signed in), most useful first. Plain labels; `hint` is a small second line. */
export const MENU_LINKS: readonly { href: string; label: string; hint?: string }[] = [
  { href: "/results", label: "Results", hint: "How bets did" },
  { href: "/live", label: "Live", hint: "Games in progress" },
  // Dec 24: signed in, the single-bet checker could only be reached from the footer (a scroll to the very bottom of Today) or the
  // Parlay page. No tab for it (Dec 8), so it sits here with the rest.
  { href: "/check", label: "Check a bet", hint: "Paste a link or search" },
  { href: "/alerts", label: "Alerts" },
  { href: "/watchlist", label: "My list" },
  { href: "/markets", label: "All bets" },
  { href: "/tools", label: "Calculators" },
  { href: "/dashboards", label: "Dashboards" },
  { href: "/settings", label: "Settings" },
  { href: "/about", label: "How it works" },
  { href: "/pricing", label: "Plan and pricing" },
  { href: "/account", label: "Account" },
];

/** Pages without a tab: the footer lists them, so none is orphaned (signed out: the public ones only). */
export const MORE_LINKS = [
  { href: "/results", label: "Results" },
  { href: "/check", label: "Check a bet" },
  { href: "/check/combo", label: "Check a parlay" },
  { href: "/markets", label: "All bets" },
  { href: "/watchlist", label: "My list" },
  { href: "/alerts", label: "Alerts" },
  { href: "/tools", label: "Calculators" },
  { href: "/dashboards", label: "Dashboards" },
  { href: "/settings", label: "Settings" },
  { href: "/status", label: "Status" },
] as const;

/** Where a link of the menu or the footer goes. All bets opens on Kalshi, the main site, as Today does: its plain address lists Polymarket's bets, and
 *  Kalshi's came only with a search, so the menu led to "All bets" without one Kalshi bet on it (Jan 1). With Kalshi off the server ignores it. */
export const linkTo = (href: string) => (href === "/markets" ? "/markets?ven=kalshi" : href);

/** The current page's item: an exact match, or a sub-page of it. /check is exact only (/check/combo is its own page). */
export const isActive = (pathname: string, href: string) => {
  return pathname === href || (href !== "/check" && href !== "/" && pathname.startsWith(href + "/"));
};
