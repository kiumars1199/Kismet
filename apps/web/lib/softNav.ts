// P6: same-page URL changes (filters, the drawer's ?m=) without a server round trip. router.push re-renders the
// page on the server (and re-runs firstPage) before the client fetch it would do anyway. Next 15 keeps
// useSearchParams / usePathname in sync with the native history API, so the screener and DrawerHost still react.
/** The last address set here: what someone picked, also after Back has moved the address (FilterPanel). */
export const went = { href: "" };

export function softNav(href: string, { replace = false, scroll = false }: { replace?: boolean; scroll?: boolean } = {}) {
  went.href = href;
  // the same place again (a sport tapped twice): no new step, or the next Back seemed to do nothing (Dec 25)
  if (!replace && new URL(href, window.location.href).href === window.location.href) replace = true;
  if (replace) window.history.replaceState(null, "", href);
  else window.history.pushState(null, "", href);
  if (scroll) window.scrollTo({ top: 0 });
}
