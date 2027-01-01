/** Polymarket's bet on who wins a half or a quarter: "Chiefs vs. Chargers: 1Q Moneyline". In its own file: the browser needs only this, and the reader of
 *  typed winners (lib/check/winner.ts) brings patterns an iPhone before iOS 16.4 can't read (e2e/older-iphones.spec.ts). */
export const PART_WINNER = /: [1-4][QH] Moneyline$/;
