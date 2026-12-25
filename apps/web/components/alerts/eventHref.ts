import { betHref } from "@/components/market/drawer";
import type { AlertEvent } from "@/lib/repo/types";

/** Where a tap on an alert goes, from the bell and from a browser notification alike. "Your week" is about My bets: both asked for a bet called
 *  "weekly", which doesn't exist (Dec 25; the notification still did after the bell was fixed). */
export const eventHref = (e: Pick<AlertEvent, "market_id" | "side_index">, pathname: string, search?: string): string =>
  e.market_id === "weekly" ? "/bets" : betHref(e.market_id, e.side_index ?? undefined, pathname, search);
