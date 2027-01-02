"use client";
// A filter button that works before the page's code has started (Dec 25): the page is drawn a moment before its buttons do anything, longest on a slow
// phone, and a tap in that moment was lost. Underneath it is a real link to the same list, as the "remove filter" pills are (AppliedPills). Once the
// code runs the tap is handled here, in place. To a screen reader and the keyboard it is the button it looks like.
import { usePathname } from "next/navigation";
import type { AnchorHTMLAttributes } from "react";
import { leaveSavedTopics } from "@/lib/filters/default-topics";
import type { FilterState } from "@/lib/filters/state";
import { queryFor, type Mode } from "./useScreener";

interface Props extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick"> {
  state: FilterState;
  patch: Partial<FilterState>;
  mode: Mode;
  onTap: () => void;
}

export function TapLink({ state, patch, mode, onTap, role = "button", className = "", ...rest }: Props) {
  const pathname = usePathname();
  return (
    <a {...rest} role={role} draggable={false} className={`select-none [-webkit-touch-callout:none] ${className}`}
      href={pathname + queryFor({ ...state, page: 1, ...leaveSavedTopics(state, patch, []) }, mode)}
      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); onTap(); }}
      onKeyDown={(e) => { if (e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }} />
  );
}
