"use client";
// Back closes an open window (Dec 25). On an iPhone a swipe from the edge is how people close things: with "Add a bet" open it left the page, and what
// they had typed was gone. Opening a window adds a step to the history (same address), and Back takes that step off.
// Closed another way (the X, Save), the step stays: taking it off ourselves (history.back) could undo a page the same tap is opening. It is passed
// over instead, the next time Back lands under it, so Back never does nothing.
import { useEffect, useRef } from "react";
import { softNav, went } from "./softNav";

interface State { kWin?: number }
const stateNow = () => (history.state ?? {}) as State;
const live = new Map<number, () => void>();   // open windows: id → close
const under = new Map<number, number>();      // a window opened from inside a window: its step → the step right under it
let last = 0;
let spare: { id: number; href: string; length: number } | null = null;   // on a step whose window is already closed
let listening = false;

/** On a step with no window left: Back should pass over it. */
const markSpare = () => {
  const id = stateNow().kWin;
  spare = id && !live.has(id) ? { id, href: location.href, length: history.length } : null;
};

function onPop(e: PopStateEvent) {
  const at = ((e.state ?? {}) as State).kWin ?? 0;
  const above = [...live].filter(([id]) => id > at);
  const pass = !above.length && !!spare && ((!!at && under.get(spare.id) === at) || (!live.has(at) && spare.href === location.href && spare.length === history.length));
  markSpare();
  above.forEach(([, close]) => close());
  if (pass) history.back();
}

const listen = () => { if (!listening) { listening = true; addEventListener("popstate", onPop); } };

/** For a window that is an address of its own (a bet's, ?m=), closed another way than Back: call it once the page's address is back. The step it was
 *  opened with stays, now a second one of the same page, and the first Back seemed to do nothing (Dec 29): it is passed over too. */
export function passOver() {
  listen();
  last = Math.max(last, stateNow().kWin ?? 0) + 1;
  try { history.replaceState({ ...history.state, kWin: last }, ""); } catch { return; }
  markSpare();
}

export function useBackCloses(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    listen();
    const top = stateNow().kWin;
    let id = top ?? 0;
    if (!top || live.has(top)) {   // else: a closed window's step is on top, use it again
      id = last = Math.max(last, top ?? 0) + 1;
      // the page's own state comes along (Next keeps its place in it), so to the site nothing has moved
      if (top) under.set(id, top);
      try { history.pushState({ ...history.state, kWin: id }, ""); } catch { return; }   // history off: Back works as it did
    }
    spare = null;
    live.set(id, () => close.current());
    return () => {
      live.delete(id);
      markSpare();
    };
  }, [open]);
}

/** For a window that filters the list behind it: Back closes it and keeps what was picked in it. Each pick moved the address on, so Back also
 *  went one pick back: the address is put right. */
export function useBackKeepsPicks(open: boolean, onClose: () => void) {
  useEffect(() => { if (open) went.href = ""; }, [open]);
  useBackCloses(open, () => {
    const picked = went.href;
    onClose();
    if (picked && picked !== location.pathname + location.search && picked.split("?")[0] === location.pathname) softNav(picked);
  });
}
