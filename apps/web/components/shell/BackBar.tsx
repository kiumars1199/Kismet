import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "@/components/kit/icons";

/** UI v2 sub-page bar (docs/design/ui-v2 Account, Alerts, Results, Invite, ComboDetail): a 44 px Back link and the page
 *  name in Inter Tight 17/700; optional actions on the right (the bet detail's Save / Alert / Share). */
export function BackBar({ href, title, actions }: { href: string; title?: string; actions?: ReactNode }) {
  return (
    <div className="-ml-3 flex items-center gap-1">
      <Link href={href} aria-label="Back" className="flex size-11 flex-none items-center justify-center rounded-button text-text hover:bg-surface">
        <ChevronLeft size={22} strokeWidth={1.8} /><LinkPending late />
      </Link>
      {title && <span className="font-heading text-[17px] font-bold">{title}</span>}
      {actions && <span className="ml-auto flex">{actions}</span>}
    </div>
  );
}
