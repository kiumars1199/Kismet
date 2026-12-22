"use client";
// Marc, Dec 22 ("if someone presses a button it has to be disgustingly quick"): a tap on a bet that opens its own page showed nothing until
// the server answered. Put this inside the <Link>: the moment the tap starts, the page's shape covers the old one, until the page is there. It
// starts under the header and stays under the phone's tab bar, so another tab can still be tapped.
// `late`: for a page fetched ahead, which is usually there in 0.1 s: the shape shows only when it isn't (no flash).
import { useLinkStatus } from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { PageSkeleton } from "./PageSkeleton";

const LATE_MS = 150;

export function LinkPending({ late = false }: { late?: boolean }) {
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
    <div data-testid="opening" style={{ top }} className="fixed inset-x-0 bottom-0 z-[35] overflow-hidden bg-background px-4 pt-5 min-[380px]:px-5 md:px-8"><PageSkeleton /></div>,
    document.body,
  );
}
