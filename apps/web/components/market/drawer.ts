// Drawer URL helpers (?m=<market id>&side=<0|1>), kept apart from DrawerHost so cards, the header bell and the
// screeners don't pull MarketDetail into every page's first load (it loads lazily with DrawerHost, LazyHosts.tsx).
import { passOver } from "@/lib/backCloses";
import { softNav } from "@/lib/softNav";
import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";

/** Query string that opens the drawer, keeping the other params of `current` (e.g. the screener filters). */
export function drawerHref(marketId: string, side?: 0 | 1, current?: string | URLSearchParams): string {
  const p = new URLSearchParams(current);
  p.set("m", marketId);
  if (side === undefined) p.delete("side");
  else p.set("side", String(side));
  return `?${p}`;
}

/** Where a saved bet or an alert opens: a Kalshi bet has its own page (no drawer); any other opens the drawer over `pathname`. */
export const betHref = (marketId: string, side: 0 | 1 | undefined, pathname: string, current?: string | URLSearchParams): string =>
  marketId.startsWith(KALSHI_ID_PREFIX) ? `/m/${encodeURIComponent(marketId)}${side === undefined ? "" : `?side=${side}`}` : pathname + drawerHref(marketId, side, current);

/** `scroll` for a link made by betHref or eventHref: a page of its own opens at its top, a drawer leaves the list where it is. Jan 2: a Kalshi bet tapped
 *  far down My list opened at the bottom of its page, its title and price out of sight. */
export const opensPage = (href: string): boolean => /^\/(m\/|bets$)/.test(href);

// The address is read when the card is tapped. Read while drawing, it drew every card again (194 on All bets) before the bet showed: 0.65 s on a slow phone (Dec 31).
const open = (marketId: string, side?: 0 | 1) => softNav(location.pathname + drawerHref(marketId, side, location.search));
const close = () => {
  const p = new URLSearchParams(location.search);
  p.delete("m");
  p.delete("side");
  const qs = p.toString();
  softNav(qs ? `${location.pathname}?${qs}` : location.pathname, { replace: true });
  passOver();
};
const drawer = { open, close };
/** Open / close the drawer from any page: `const { open, close } = useOpenDrawer()`. */
export const useOpenDrawer = () => drawer;
