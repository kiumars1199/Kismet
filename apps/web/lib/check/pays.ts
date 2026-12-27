import { hitPays } from "@/lib/mult";

/** What a $1 stake returns if the bet wins, after the fee, as a multiplier. Below 1x (a price near 100% plus its fee) a win still returns
 *  less than the stake, and "1.00x" would hide that: it reads "less than 1x" (T-wt3i). `id`: the bet's own, so a Kalshi bet reads as on its card and on Kalshi ("20.83x", not "20.8x"). */
export const paysAfterFee = (x: number, id = "") => (x < 1 ? "less than 1x" : hitPays({ id, pays: x }));
