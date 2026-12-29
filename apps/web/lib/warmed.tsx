"use client";
// A window whose code is fetched before it is asked for. Loaded on its tap, "Add a bet" took 0.3 s to open the first time and 0.02 s after (Dec 29):
// part of that is the download, the rest is React, which holds a just-loaded lazy piece back for up to 0.3 s. So it is fetched once the page has
// settled, and drawn directly from then on (DrawerGate does the same for a bet's window). Tapped sooner, it loads as before.
import { useEffect, useState, type ComponentType } from "react";

/** `Lazy`: the piece as next/dynamic draws it, `load`: the same piece's code. Gives the piece, and a hook for the page that can open it. */
export function warmed<P extends object>(Lazy: ComponentType<P>, load: () => Promise<ComponentType<P>>) {
  let ready: ComponentType<P> | null = null;
  function Warmed(props: P) {
    const [Piece] = useState<ComponentType<P>>(() => ready ?? Lazy);   // kept while it is open: a swap would empty what was typed in it
    return <Piece {...props} />;
  }
  const useWarm = (afterMs = 1_500) => useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => void load().then((piece) => { ready = piece; }, () => { /* offline: it loads on the tap */ }), afterMs);
    return () => clearTimeout(t);
  }, [afterMs]);
  return [Warmed, useWarm] as const;
}
