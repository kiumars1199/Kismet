"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { pagePath } from "@/lib/pagePath";
import { SALES_TABS, TABS, isActive } from "./nav";
import { LinkPending } from "./LinkPending";
import { TabGlyph } from "./TabGlyph";
import { useMe, type HeaderHint } from "@/lib/me";
import dynamic from "next/dynamic";
import { FreshnessPill } from "@/components/header/FreshnessPill";
import { AccountLink } from "@/components/auth/AccountLink";
import { STAR } from "@/components/shell/brand";

/** The mark and wordmark (docs/design/ui-v2 header): a star on a 26 px Ice square, "Kismet" in Inter Tight 800. */
/** `tabbed`: a Today tab on the same page loads the whole page ahead, and a tap here uses that copy. Without it the logo asked for a second, lighter
 *  copy, so every signed-in page made the server start Today twice (Dec 25). */
export function Logo({ tabbed = false }: { tabbed?: boolean }) {
  return (
    /* translate="no": "kismet" is also an ordinary word, and a browser translating the page may turn the logo into its own word for "fate"
       (Dec 25). The name in running text is left to the translator, which keeps a capitalised name far more often than a word alone. */
    <Link href="/" translate="no" prefetch={tabbed ? false : undefined} className="flex min-h-11 flex-none items-center gap-2 font-heading text-[22px] font-extrabold tracking-[-0.01em]">
      <span aria-hidden="true" className="flex size-[26px] items-center justify-center rounded-[8px] bg-accent">
        <svg width="15" height="15" viewBox="0 0 24 24" className="fill-on-accent"><path d={STAR} /></svg>
      </span>
      Kismet
    </Link>
  );
}

// T-295: own chunks, loaded only where they render (never on the signed-out pages: the landing stays light).
// ssr: false, because a server-rendered next/dynamic adds a <link rel=preload> without the CSP nonce, which
// 'strict-dynamic' blocks. The placeholders are the same size as the real thing, so the bar does not move.
const SearchCombobox = dynamic(() => import("@/components/search/SearchCombobox").then((m) => m.SearchCombobox), {
  ssr: false,
  loading: () => <div className="size-11 md:h-11 md:w-full md:max-w-[340px] md:rounded-input md:border md:border-border md:bg-input" />,
});
const Bell = dynamic(() => import("@/components/header/Bell").then((m) => m.Bell), {
  ssr: false,
  loading: () => <div aria-hidden="true" className="size-11" />,
});

const tabClass = (active: boolean) =>
  `flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors ${active
    ? "bg-accent-bg text-accent"
    : "text-muted hover:bg-surface hover:text-text"}`;

// UI v2 top bar: logo, Search, Alerts, Menu. Below 1024 px the 3 tabs live in the bottom bar (MobileNav); from 1024 px the
// same 3 tabs sit in this bar, which is sticky from 1024 px (T-wt2l), inside the page's max width.
export function Header({ signedOutHint = false, hint = null }: { signedOutHint?: boolean; hint?: HeaderHint | null }) {
  const pathname = pagePath(usePathname());
  const me = useMe();
  // T-276: signed out, the app tabs, search and alerts all lead to the sign-up wall, so show the sales pages.
  // Until /api/me answers, the layout's hints (accounts on, no session cookie: T-295) decide.
  const signedOut = me ? !!me.auth && !me.user : hint ? !hint.signedIn : signedOutHint;
  return (
    <header className="md:border-b md:border-border lg:sticky lg:top-0 lg:z-30 lg:bg-background/90 lg:backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1400px] items-center justify-between gap-3 pl-4 pr-3 pt-4 min-[380px]:pl-5 md:h-16 md:gap-4 md:px-8 md:pt-0 lg:gap-6">
        <Logo tabbed={!signedOut && pathname !== "/onboarding"} />
        <nav aria-label="Main" className="hidden flex-[1_0_auto] items-center gap-1 lg:flex">
          {(signedOut ? SALES_TABS.map((t) => ({ ...t, icon: null })) : TABS).map((t) => {
            const active = signedOut ? pathname === t.href : isActive(pathname, t.href);
            return (
              <Link key={t.href} href={t.href} prefetch={signedOut || pathname === "/onboarding" ? undefined : true} aria-current={active ? "page" : undefined} className={tabClass(active)}>
                {t.icon && <TabGlyph icon={t.icon} size={20} />}
                {t.label}
                {!signedOut && <LinkPending late />}
              </Link>
            );
          })}
        </nav>
        {/* signed in, the room is for the search box; signed out (Log in, Sign up) the group takes only its own width, so the tabs fit */}
        <div className={`flex min-w-0 items-center justify-end md:gap-2 ${signedOut ? "flex-none" : "md:flex-[0_1_520px] xl:basis-[610px]"}`}>
          {!signedOut && <SearchCombobox />}
          {!signedOut && <span className="contents max-xl:hidden"><FreshnessPill /></span>}
          {!signedOut && <Bell />}
          <AccountLink signedOutHint={signedOutHint} hint={hint} />
        </div>
      </div>
    </header>
  );
}
