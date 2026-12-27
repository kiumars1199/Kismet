"use client";
// Top bar, right end (UI v2): the Menu button when signed in (AccountMenu: Account, Log out and every page without a tab) (demo mode counts as signed in), "Log in" + "Sign up"
// when signed out. Admins reach /admin from the Account page (its admin row), not from the bar.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { pagePath } from "@/lib/pagePath";
import { headerView, useMe, type HeaderHint } from "@/lib/me";
import { AccountMenu } from "@/components/shell/AccountMenu";
// Inside Log in and Sign up (Dec 27): on a slow connection a tap showed nothing until the page had loaded. With this the page's shape is
// up 150 ms after the tap; a page that is already there never shows it.
import { LinkPending } from "@/components/shell/LinkPending";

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
  if (!me && !signedOutHint && !hint) return <span aria-hidden="true" className="size-11 flex-none" />;   // unknown yet: hold the icon's place
  if (view?.signedIn || demo) {
    return <AccountMenu signOut={!demo} />;
  }
  return (
    <>
      {!onLogin && <Link href="/login" className="flex min-h-11 flex-none items-center whitespace-nowrap rounded-button px-2 text-sm font-medium text-muted hover:text-text sm:px-2.5">Log in<LinkPending late /></Link>}
      {!onSignup && <Link href="/signup" className="flex min-h-11 flex-none items-center whitespace-nowrap rounded-button bg-accent px-3.5 text-sm font-bold text-on-accent hover:bg-accent-hover">Sign up<LinkPending late /></Link>}
    </>
  );
}
