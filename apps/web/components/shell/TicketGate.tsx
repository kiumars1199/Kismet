"use client";
// Loaded by LazyHosts as the site-wide ticket host. The real one (components/trade/TradeTicket, with the order checks it needs: about
// 30 kB compressed) was fetched on every page by every visitor, and then drew nothing unless trading is on for that person (Dec 26).
// It is fetched now only once the trade config says it is on. Nothing changes for someone who can trade: the ticket cannot open before
// that answer in either case (TradeButton and the parlay tray wait for the same one).
import dynamic from "next/dynamic";
import { useTradeConfig } from "@/lib/trade/ext";

const Host = dynamic(() => import("@/components/trade/TradeTicket").then((m) => m.TicketHost), { ssr: false });

export function TicketHost() {
  return useTradeConfig() ? <Host /> : null;
}
