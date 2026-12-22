"use client";
// Loaded by LazyHosts as the site-wide drawer host. The real DrawerHost (MarketDetail, ~13 kB) is fetched only once a
// URL asks for the drawer (?m=<market id>), not on every page load (Lighthouse TBT, AUDIT run 3 fail 5).
import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useMe } from "@/lib/me";

const load = () => import("./DrawerHost").then((m) => m.DrawerHost);
const Host = dynamic(load, { ssr: false });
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
  // Signed in, a tap on a bet waited for this code first (0.4 s on a phone): fetch it once the page has settled
  const signedIn = !!me && !signedOut;
  useEffect(() => {
    if (!signedIn) return;
    const t = setTimeout(() => void load().catch(() => {}), PRELOAD_MS);
    return () => clearTimeout(t);
  }, [signedIn]);
  return id && !signedOut && !onCheck ? <Host /> : null;
}
