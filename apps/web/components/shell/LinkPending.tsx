"use client";
// Marc, Dec 22 ("if someone presses a button it has to be disgustingly quick"): a tap on a bet that opens its own page showed nothing until
// the server answered. Put this inside the <Link>: the moment the tap starts, the page's shape covers the old one, until the page is there. It
// starts under the header and stays under the phone's tab bar, so another tab can still be tapped.
// `late`: for a page fetched ahead, which is usually there in 0.1 s: the shape shows only when it isn't (no flash).
import { useLinkStatus } from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PageSkeleton } from "./PageSkeleton";

const LATE_MS = 150;

/** `preview`: what the page will show, drawn from what the list already knows (a bet's title, payout and price); without it, grey shapes.
 *  inert: it is there to read for a moment, and the real page's buttons take over when it lands. */
export function LinkPending({ late = false, preview }: { late?: boolean; preview?: () => ReactNode }) {
  const { pending } = useLinkStatus();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!pending || !late) return;
    const t = setTimeout(() => setWaited(true), LATE_MS);
    return () => { clearTimeout(t); setWaited(false); };
  }, [pending, late]);
  if (!pending || (late && !waited)) return null;
  const top = Math.max(0, document.querySelector("header")?.getBoundingClientRect().bottom ?? 0);
  return createPortal(
    <div data-testid="opening" style={{ top }} className="fixed inset-x-0 bottom-0 z-[35] overflow-hidden bg-background px-4 pt-4 min-[380px]:px-5 [@media(max-height:700px)]:pt-2 md:px-8 md:pt-6">{preview ? <div inert>{preview()}</div> : <PageSkeleton />}</div>,
    document.body,
  );
}
