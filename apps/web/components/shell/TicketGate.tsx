"use client";
// Loaded by LazyHosts as the site-wide ticket host. The real one (components/trade/TradeTicket, with the order checks it needs: about
// 30 kB compressed) was fetched on every page by every visitor, and then drew nothing unless trading is on for that person (Dec 26).
// It is fetched now only once the trade config says it is on. Nothing changes for someone who can trade: the ticket cannot open before
// that answer in either case (TradeButton and the parlay tray wait for the same one).
import dynamic from "next/dynamic";
import { useState } from "react";
import { useMe } from "@/lib/me";
import { useTradeConfig } from "@/lib/trade/ext";

const Host = dynamic(() => import("@/components/trade/TradeTicket").then((m) => m.TicketHost), { ssr: false });

/** Asks the site whether trading is on for this person (one request per page load), and loads the ticket if it is. */
function Asked() {
  return useTradeConfig() ? <Host /> : null;
}

export function TicketHost() {
  // Signed out, trading is never on, and this was the only thing on the page asking: one request to the server on every page a visitor
  // opened, to hear "no" (Dec 26). The page arrives saying whether anyone is signed in (<body data-session>, app/layout.tsx), so a
  // signed-out page does not ask. If that turns out wrong (the account loads after all), it asks then.
  const [arrivedSignedOut] = useState(() => typeof document !== "undefined" && document.body.dataset.session === "out");
  const signedIn = !!useMe()?.user;
  return arrivedSignedOut && !signedIn ? null : <Asked />;
}
