import Link from "next/link";
import { LEGAL_PAGES } from "@/components/legal/Legal";
import { SITE } from "@/lib/site";
import { HelpLine } from "@/components/shell/HelpLine";
import { MORE_LINKS } from "@/components/shell/nav";

export const DISCLAIMER = "Market analytics, not financial advice. Based on past results. 18+.";

const link = "inline-flex min-h-11 items-center px-2 text-faint hover:text-text md:min-h-6 md:px-1 md:py-0.5 md:pointer-coarse:min-h-11";

// Rendered on every page (CLAUDE.md rule 5, docs/14 §3). Bottom padding on phones clears the tab bar. UI v2: the pages
// that lost their tab (All markets, My list, Tools…) are listed here, so none is orphaned; Admin is on /account.
export function Footer() {
  return (
    <footer className="border-t border-border pb-28 pt-5 text-xs text-muted lg:pb-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 px-5 md:px-8">
        <div className="flex flex-col gap-1">
          <p data-testid="disclaimer" className="text-[13px] text-muted">{DISCLAIMER}</p>
          <HelpLine className="max-w-xl" />
          <p className="text-faint">© {new Date().getFullYear()} {SITE.operator}</p>
        </div>
        <nav aria-label="More" className="-mx-2 flex flex-wrap gap-x-0.5 md:-mx-1 md:gap-x-2 md:gap-y-1">
          {MORE_LINKS.map((p) => <Link key={p.href} href={p.href} className={link}>{p.label}</Link>)}
        </nav>
        <nav aria-label="Site" className="-mx-2 flex flex-wrap gap-x-0.5 md:-mx-1 md:gap-x-2 md:gap-y-1">
          {[{ href: "/about", label: "How it works" }, { href: "/pricing", label: "Pricing" }, ...LEGAL_PAGES].map((p) => (
            <Link key={p.href} href={p.href} className={link}>{p.label}</Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
