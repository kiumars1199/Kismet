"use client";
// Loaded by LazyHosts as the site-wide parlay tray. Building a parlay needs an account, so a signed-out page, which was sent the tray and drew
// nothing with it, does without (Dec 26: see TicketGate, the same rule). Signed in it is fetched at once, not when the plan is known: the tray is
// what reads the parlay saved in this browser, and that has to happen before a bet can be added to it.
import dynamic from "next/dynamic";
import { useState } from "react";
import { useMe } from "@/lib/me";

const Tray = dynamic(() => import("./ComboTray").then((m) => m.ComboTray), { ssr: false });

export function TrayGate() {
  const [arrivedSignedOut] = useState(() => typeof document !== "undefined" && document.body.dataset.session === "out");
  const signedIn = !!useMe()?.user;
  return arrivedSignedOut && !signedIn ? null : <Tray />;
}
