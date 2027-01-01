import Link from "next/link";
import { LEGAL_PAGES } from "@/components/legal/Legal";
import { SITE } from "@/lib/site";
import { HelpLine } from "@/components/shell/HelpLine";
// The footer's links (Dec 28): a tap on a slow connection showed nothing until the next page had loaded, and the legal pages are not
// fetched ahead at all (below), so they were the slowest taps on the site. The next page's shape is up 150 ms after the tap.
import { LinkPending } from "@/components/shell/LinkPending";
import { MORE_LINKS, linkTo } from "@/components/shell/nav";
import { APP_PAGES, under } from "@/lib/auth/public-paths";

export const DISCLAIMER = "Market analytics, not financial advice. Based on past results. 18+.";

const link = "inline-flex min-h-11 items-center px-2 text-faint hover:text-text md:min-h-6 md:px-1 md:py-0.5 md:pointer-coarse:min-h-11 md:pointer-coarse:px-2";

// Rendered on every page (CLAUDE.md rule 5, docs/14 §3). Bottom padding on phones clears the tab bar. UI v2: the pages
// that lost their tab (All markets, My list, Tools…) are listed here, so none is orphaned; Admin is on /account. Signed out (the
// layout's server-side hint, T-276), the app pages behind the sign-up wall are left out: their links would only prefetch a redirect.
export function Footer({ signedOut = false }: { signedOut?: boolean }) {
  const more = signedOut ? MORE_LINKS.filter((p) => !under(p.href, APP_PAGES)) : MORE_LINKS;
  return (
    <footer data-site-footer="" className="border-t border-border pb-28 pt-5 text-xs text-muted lg:pb-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 px-4 min-[380px]:px-5 md:px-8">
        <div className="flex flex-col gap-1">
          <p data-testid="disclaimer" className="text-[13px] text-muted">{DISCLAIMER}</p>
          <HelpLine className="max-w-xl" />
          <p className="text-faint">© {new Date().getFullYear()} {SITE.operator}</p>
        </div>
        <nav aria-label="More" className="-mx-2 flex flex-wrap gap-x-0.5 md:-mx-1 md:gap-x-2 md:gap-y-1">
          {more.map((p) => <Link key={p.href} href={linkTo(p.href)} className={link}>{p.label}<LinkPending late /></Link>)}
        </nav>
        <nav aria-label="Site" className="-mx-2 flex flex-wrap gap-x-0.5 md:-mx-1 md:gap-x-2 md:gap-y-1">
          {[{ href: "/about", label: "How it works" }, { href: "/pricing", label: "Pricing" }, ...LEGAL_PAGES].map((p) => (   // the legal pages load when tapped: five requests saved on every page short enough to show the footer (Dec 25)
            <Link key={p.href} href={p.href} prefetch={LEGAL_PAGES.some((l) => l.href === p.href) ? false : undefined} className={link}>{p.label}<LinkPending late /></Link>
          ))}
        </nav>
      </div>
      <span hidden data-end="" />{/* the whole footer is here: globals.css shows it only then */}
    </footer>
  );
}
