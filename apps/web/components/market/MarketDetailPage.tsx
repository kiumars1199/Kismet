"use client";
// A Polymarket bet on its own page. Its code (about 35 kB) is asked for by that page alone: every Kalshi bet, and a shared link opened signed out,
// come from the same address (/m/…) and downloaded it too, for nothing (Dec 27). Still drawn on the server, so the first page has the whole bet.
// No `loading`: after a tap the page before it stays until this one is here, instead of an empty page.
import dynamic from "next/dynamic";

export const MarketDetailPage = dynamic(() => import("./MarketDetail").then((m) => m.MarketDetail));
