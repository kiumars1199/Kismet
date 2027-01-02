"use client";
// The landing's card when it has to show Polymarket bets (Kalshi data off or not answering). In its own chunk: the live page shows Kalshi rows, and
// this card's live price and "Why this bet?" code was 26 kB of a first visit (pnpm check:js). Still server-rendered when used.
import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { BetCard } from "@/components/market/BetCard";

const Card = dynamic(() => import("@/components/market/BetCard").then((m) => m.BetCard));
export const PolyCard = (p: ComponentProps<typeof BetCard>) => <Card {...p} />;
