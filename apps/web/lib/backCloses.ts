"use client";
// Back closes an open window (Dec 25). On an iPhone a swipe from the edge is how people close things: with "Add a bet" open it left the page, and what
// they had typed was gone. Opening a window adds a step to the history (same address), and Back takes that step off.
// Closed another way (the X, Save), the step stays: taking it off ourselves (history.back) could undo a page the same tap is opening. It is passed
// over instead, the next time Back lands under it, so Back never does nothing.
import { useEffect, useRef } from "react";

interface State { kWin?: number }
const stateNow = () => (history.state ?? {}) as State;
const live = new Map<number, () => void>();   // open windows: id → close
let last = 0;
let spare: { href: string; length: number } | null = null;   // on (or just above) a step whose window is already closed
let listening = false;

function onPop(e: PopStateEvent) {
  const at = ((e.state ?? {}) as State).kWin ?? 0;
  const above = [...live].filter(([id]) => id > at);
  if (above.length) { spare = null; above.forEach(([, close]) => close()); return; }
  if (at) { spare = live.has(at) ? null : { href: location.href, length: history.length }; return; }
  const pass = spare?.href === location.href && spare.length === history.length;
  spare = null;
  if (pass) history.back();
}

export function useBackCloses(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    if (!listening) { listening = true; addEventListener("popstate", onPop); }
    const top = stateNow().kWin;
    let id = top ?? 0;
    if (!top || live.has(top)) {   // else: a closed window's step is on top, use it again
      id = last = Math.max(last, top ?? 0) + 1;
      // the page's own state comes along (Next keeps its place in it), so to the site nothing has moved
      try { history.pushState({ ...history.state, kWin: id }, ""); } catch { return; }   // history off: Back works as it did
    }
    spare = null;
    live.set(id, () => close.current());
    return () => {
      live.delete(id);
      if (stateNow().kWin === id) spare = { href: location.href, length: history.length };
    };
  }, [open]);
}
