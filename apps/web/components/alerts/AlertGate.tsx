"use client";
// Loaded by LazyHosts as the site-wide alert check. The real one (AlertRunner, with the rules it runs) was fetched on every page by every
// visitor, and signed out there is no alert to check: saving one needs an account (Dec 26). It is fetched once this person can have some.
import dynamic from "next/dynamic";
import { useMe } from "@/lib/me";
import { DEMO_MODE } from "@/lib/repo";

const Runner = dynamic(() => import("@/components/alerts/AlertRunner").then((m) => m.AlertRunner), { ssr: false });

export function AlertGate() {
  const me = useMe();
  // demo, or a build without accounts: the alerts are in this browser
  return DEMO_MODE || (me && (!me.auth || me.user)) ? <Runner /> : null;
}
