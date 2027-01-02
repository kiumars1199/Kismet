"use client";
// Top bar, right end (UI v2): the Menu button when signed in (AccountMenu: Account, Log out and every page without a tab) (demo mode counts as signed in), "Log in" + "Sign up"
// when signed out. Admins reach /admin from the Account page (its admin row), not from the bar.
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import { pagePath } from "@/lib/pagePath";
import { headerView, useMe, type HeaderHint } from "@/lib/me";
import { AccountMenu } from "@/components/shell/AccountMenu";
// Inside Log in and Sign up (Dec 27): on a slow connection a tap showed nothing until the page had loaded. With this the page's shape is
// up 150 ms after the tap; a page that is already there never shows it.
import { LinkPending, usePush } from "@/components/shell/LinkPending";

// signedOutHint (T-295): accounts on and no session cookie, so the buttons render with the page instead of popping in
// when /api/me answers (that moved the whole page down: CLS on every prerendered page).
// hint (#17/#73): signed in with a session cookie, the layout already knows who this is, so Account is in the first
// HTML of every page instead of appearing when /api/me answers.
export function AccountLink({ signedOutHint = false, hint = null }: { signedOutHint?: boolean; hint?: HeaderHint | null }) {
  const me = useMe();
  const view = headerView(me, hint);
  const path = pagePath(usePathname());   // not the raw value: the ready-made /signup reads "/signed-out/signup" on the server (lib/pagePath.ts)
  const onLogin = /^\/login(\/|$)/.test(path), onSignup = /^\/signup(\/|$)/.test(path);   // an auth page shows only the other page's link
  const demo = me ? !me.auth : false;
  const { push, opening } = usePush();   // not router.push: on a slow connection that tap showed nothing until the log-in page was there (Dec 28)
  if (!me && !signedOutHint && !hint) return <span aria-hidden="true" className="size-11 flex-none" />;   // unknown yet: hold the icon's place
  if (view?.signedIn || demo) {
    return <AccountMenu signOut={!demo} />;
  }
  // "Log in" comes back to the page it was tapped on (Dec 28). It went to Today: someone with an account, signed out and stopped at
  // the free-check limit on a bet, logged in and had to find the bet again. The page is in the link as rendered; what follows the "?"
  // in the address is added on the tap, since a page made ahead of time is rendered without it. Not from the homepage or the
  // sign-in pages themselves: there is nothing there to come back to.
  const back = path === "/" || onSignup || /^\/(reset-password|auth|onboarding)(\/|$)/.test(path) ? "" : path;
  const loginHref = back ? `/login?next=${encodeURIComponent(back)}` : "/login";
  const toLogin = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!back || !window.location.search || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    push(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  };
  // "Sign up" does the same from a bet or a search on Check a bet (Jan 2). It went to Today: a visitor who checked a bet and then tapped
  // Sign up had to search for the bet again, while "Log in" beside it, and the sign-up link in the limit card, both came back to it.
  // Only from Check a bet, and only with something to come back to (what follows the "?"): the link itself stays plain /signup, the
  // page made ahead of time, and from anywhere else a new account starts on Today, as before. Not from a bet's own page (review): the
  // sign-up page names the bet from the address, and a shared link's or an ended bet's address would name the wrong one or none.
  const toSignup = (e: MouseEvent<HTMLAnchorElement>) => {
    if (path !== "/check" || !window.location.search || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    push(`/signup?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  };
  return (
    <>
      {opening}
      {!onLogin && <Link href={loginHref} onClick={toLogin} className="flex min-h-11 flex-none items-center whitespace-nowrap rounded-button px-2 text-sm font-medium text-muted hover:text-text sm:px-2.5">Log in<LinkPending late /></Link>}
      {!onSignup && <Link href="/signup" onClick={toSignup} data-testid="header-signup" className="flex min-h-11 flex-none items-center whitespace-nowrap rounded-button bg-accent px-3.5 text-sm font-bold text-on-accent hover:bg-accent-hover">Sign up<LinkPending late /></Link>}
    </>
  );
}
