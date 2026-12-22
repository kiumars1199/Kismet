"use client";
// Marc, Dec 22 ("if someone presses a button it has to be disgustingly quick"): a tap on a bet that opens its own page showed nothing until
// the server answered. Put this inside the <Link>: the moment the tap starts, the bet page's shape covers the list, until the page is there.
import { useLinkStatus } from "next/link";
import { createPortal } from "react-dom";
import { PageSkeleton } from "./PageSkeleton";

export function LinkPending() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return createPortal(
    <div data-testid="opening" className="fixed inset-0 z-30 overflow-hidden bg-background px-4 pt-20 min-[380px]:px-5 md:px-8"><PageSkeleton /></div>,
    document.body,
  );
}
