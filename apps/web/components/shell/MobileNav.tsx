"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SALES_TABS, TABS, isActive } from "./nav";
import { TabGlyph } from "./TabGlyph";
import { useMe, type HeaderHint } from "@/lib/me";

// Phones and tablets (<1024 px): the UI v2 bottom tab bar (docs/design/ui-v2 Main): Best bets · Combos · Check · My bets, icon over
// label, current tab in Ice. Pages that lost their tab are listed in the footer (nav.ts MORE_LINKS).
export function MobileNav({ signedOutHint = false, hint = null }: { signedOutHint?: boolean; hint?: HeaderHint | null }) {
  const pathname = usePathname();
  const me = useMe();
  const bar = "fixed inset-x-0 bottom-0 z-40 grid border-t border-border bg-background px-3 pt-2 pb-[max(env(safe-area-inset-bottom),14px)] lg:hidden";
  const tab = "flex min-h-11 flex-col items-center justify-center gap-1 text-center text-[12px] leading-tight";
  if (me ? me.auth && !me.user : hint ? !hint.signedIn : signedOutHint) {   // before /api/me answers: the layout's hint (T-295)
    // T-276: signed out, the app tabs only lead to the sign-up wall; show the sales pages and sign-up instead.
    return (
      <nav aria-label="Main" className={`${bar} grid-cols-5`}>
        {SALES_TABS.map((t) => {
          const on = pathname === t.href;
          return (
            <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`${tab} ${on ? "font-semibold text-accent" : "font-medium text-faint"}`}>
              {t.label}
            </Link>
          );
        })}
        <Link href="/signup" aria-current={pathname === "/signup" ? "page" : undefined} className={`${tab} font-bold text-accent`}>Sign up</Link>
      </nav>
    );
  }
  return (
    <nav aria-label="Main" className={`${bar} grid-cols-4`}>
      {TABS.map((t) => {
        const on = isActive(pathname, t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} className={`${tab} ${on ? "font-semibold text-accent" : "font-medium text-faint"}`}>
            <TabGlyph icon={t.icon} />
            <span>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
