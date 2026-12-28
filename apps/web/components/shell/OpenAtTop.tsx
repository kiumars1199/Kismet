"use client";
// A page opened by a tap starts at its top (Dec 28). It did not when the page before was scrolled just a little: scroll Home down by a
// finger's width, tap Pricing, and Pricing opened that far down, with the top bar cut off or gone. The framework only moves to the top
// when the new page's start is off screen; within the first 80 px or so it is still on screen, so it left the scroll where it was.
//
// Only that case: a new page (the path changed), reached by a tap (not Back or Forward, which put you back where you were), not a link
// to a place on the page (#...), and only when the scroll is that small. A page scrolled further already opens at the top.
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/** The start of a page is still on screen up to here, which is when the framework leaves the scroll alone. */
export const NEAR_TOP_PX = 120;

export function OpenAtTop() {
  const path = usePathname();
  const first = useRef(true);
  const popped = useRef(0);
  useEffect(() => {
    const on = () => { popped.current = Date.now(); };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }   // the first page of a visit: the browser's own position
    if (Date.now() - popped.current < 1_500) return;          // Back or Forward
    if (window.location.hash) return;
    if (window.scrollY > 0 && window.scrollY <= NEAR_TOP_PX) window.scrollTo({ top: 0, behavior: "instant" });
  }, [path]);
  return null;
}
