"use client";

import Link, { useLinkStatus } from "next/link";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { pagePath } from "@/lib/pagePath";
import { SALES_TABS, TABS, isActive } from "./nav";
import { LinkPending } from "./LinkPending";
import { TabGlyph } from "./TabGlyph";
import { useMe, type HeaderHint } from "@/lib/me";
import { tabTapped } from "@/lib/tabTap";

/** The tapped tab lights up at once, while its page is still being drawn. */
function TabFace({ t }: { t: (typeof TABS)[number] }) {
  const { pending } = useLinkStatus();
  return (
    <span data-pending={pending || undefined} className="flex flex-col items-center gap-1 data-pending:text-accent">
      <TabGlyph icon={t.icon} />
      <span>{t.label}</span>
      <LinkPending late />
    </span>
  );
}

/** The signed-out bar's tabs answer a tap as the signed-in ones do (Jan 1): on a slow connection a tap on Pricing, How it works or
 *  Sign up showed nothing at all until the page was there, the one place in the shell that did. The label lights at once, and the
 *  page's shape shows if it is not there in a moment. */
function SalesFace({ children }: { children: ReactNode }) {
  const { pending } = useLinkStatus();
  return <span data-pending={pending || undefined} className="data-pending:text-accent">{children}<LinkPending late /></span>;
}

// Phones and tablets (<1024 px): the UI v2 bottom tab bar (docs/design/ui-v2 Main): Today · Parlay · My bets, icon over
// label, current tab in Ice. Everything else is in the header's Menu (AccountMenu) and the footer (nav.ts MORE_LINKS). Signed out: How it works · Pricing · Sign up.
export function MobileNav({ signedOutHint = false, hint = null }: { signedOutHint?: boolean; hint?: HeaderHint | null }) {
  const pathname = pagePath(usePathname());
  const me = useMe();
  const bar = "fixed inset-x-0 bottom-0 z-40 grid border-t border-border bg-background px-3 pt-2 pb-[max(env(safe-area-inset-bottom),14px)] lg:hidden";
  const tab = "flex min-h-11 flex-col items-center justify-center gap-1 text-center text-[12px] leading-tight";
  if (me ? me.auth && !me.user : hint ? !hint.signedIn : signedOutHint) {   // before /api/me answers: the layout's hint (T-295)
    // T-276: signed out, the app tabs only lead to the sign-up wall; show the sales pages and sign-up instead.
    return (
      <nav aria-label="Main" data-tab-bar className={`${bar} grid-cols-3`}>
        {SALES_TABS.map((t) => {
          const on = pathname === t.href;
          return (
            <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`${tab} ${on ? "font-semibold text-accent" : "font-medium text-faint"}`}>
              <SalesFace>{t.label}</SalesFace>
            </Link>
          );
        })}
        <Link href="/signup" prefetch={true} aria-current={pathname === "/signup" ? "page" : undefined} className={`${tab} font-bold text-accent`}><SalesFace>Sign up</SalesFace></Link>
      </nav>
    );
  }
  return (
    <nav aria-label="Main" data-tab-bar className={`${bar} grid-cols-3`}>
      {TABS.map((t) => {
        const on = isActive(pathname, t.href);
        return (   // prefetch: the whole page, not just its loading shape, so a tap on a tab shows it at once (not during setup, whose answers change Today)
          <Link key={t.href} href={t.href} prefetch={pathname === "/onboarding" ? undefined : true} onClick={t.href === "/" && pathname !== "/" ? tabTapped : undefined} aria-current={on ? "page" : undefined} className={`${tab} ${on ? "font-semibold text-accent" : "font-medium text-faint"}`}>
            <TabFace t={t} />
          </Link>
        );
      })}
    </nav>
  );
}
