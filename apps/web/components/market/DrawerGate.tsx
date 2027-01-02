"use client";
// Loaded by LazyHosts as the site-wide drawer host. The real DrawerHost (MarketDetail, ~13 kB) is fetched only once a
// URL asks for the drawer (?m=<market id>), not on every page load (Lighthouse TBT, AUDIT run 3 fail 5).
import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { useMe } from "@/lib/me";

const Host = dynamic(() => import("./DrawerHost").then((m) => m.DrawerHost), { ssr: false });
const PRELOAD_MS = 1_500;

export function DrawerHost() {
  // /check?m=<id>&side=<0|1> (F1) uses the same ?m= but is its own page: no drawer, no sign-up redirect there
  const path = usePathname();
  const onCheck = path === "/check" || path.startsWith("/check/");
  const id = useSearchParams().get("m");
  const me = useMe();
  // T-276: the drawer's data needs an account. A signed-out click (a landing card) goes to sign-up, then to the market.
  const signedOut = !!me?.auth && !me.user;
  useEffect(() => {
    if (id && signedOut && !onCheck) window.location.assign(`/signup?next=${encodeURIComponent(`/m/${id}`)}`);
  }, [id, signedOut, onCheck]);
  // Signed in, the first tap on a bet waited 0.4 s on a phone: for this code, then for React, which holds a just-loaded lazy piece back
  // for up to 0.3 s. Fetch it once the page has settled and render it directly from then on.
  const signedIn = !!me && !signedOut;
  const [Ready, setReady] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    const t = setTimeout(() => void import("./DrawerHost").then((m) => { if (live) setReady(() => m.DrawerHost); }, () => {}), PRELOAD_MS);
    return () => { live = false; clearTimeout(t); };
  }, [signedIn]);
  // The drawer that is open keeps the component it opened with, so it never remounts when the ready copy arrives
  const open = !!id && !signedOut && !onCheck;
  const lazyOpen = useRef(false);
  if (!open) lazyOpen.current = false;
  else if (!Ready) lazyOpen.current = true;
  if (!open) return null;
  return Ready && !lazyOpen.current ? <Ready /> : <Host />;
}
