"use client";
// Letters typed before the page's code has started (a slow phone): React hands them over a moment after it starts, but a page that draws itself again
// at once has emptied the box by then (Dec 25: "lakers" vanished from the parlay checker). Called first in the component, this takes them over in time.
import { useLayoutEffect, type RefObject } from "react";

/** The boxes that take over their own early letters, so components/shell/EarlyTaps.tsx leaves them alone. */
export const takenOver = new WeakSet<Element>();

export function useEarlyText(box: RefObject<HTMLInputElement | null>, set: (text: string) => void) {
  useLayoutEffect(() => {
    if (box.current) takenOver.add(box.current);
    const typed = box.current?.value;
    if (typed) set(typed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
