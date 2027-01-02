// F1/F2: a market whose closes_at has passed is not a bet any more: no score, no combo leg. Same rule as the lists
// (lib/filters/apply.ts openOnly / nowFor), so DATA_CLOCK=scan keeps fixture markets open in tests.
import { nowFor } from "@/lib/filters/apply";
import { getKalshiIndex, type Store } from "@/lib/data/store";
import { linkStarted, STARTED } from "./started-link";

export const isOpen = (m: { closes_at: number }, now: number): boolean => m.closes_at > now;
export const isOpenIn = (m: { closes_at: number }, store: Pick<Store, "meta">): boolean => isOpen(m, nowFor(store));
export const NOT_OPEN = "We couldn't find an open bet at that link";

/** The answer for a link that leads to no bet we can check; `kalshi`: a Kalshi link's ticker parts. */
export async function noBet(store: Pick<Store, "meta">, kalshi: readonly string[] | null): Promise<Response> {
  const started = !!kalshi && linkStarted((await getKalshiIndex())?.rows ?? [], kalshi, nowFor(store));
  return Response.json(started ? { error: STARTED, code: "started" } : { error: NOT_OPEN, code: "not_found" }, { status: 404 });
}
