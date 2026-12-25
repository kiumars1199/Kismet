// K1 follow-up (owner, Dec 5): signed-out marketing copy names the venue the site is built on. With KALSHI_DATA_PERMISSION=true that is
// Kalshi (Polymarket is the secondary venue); with it off every string is today's Polymarket wording, byte for byte.
// Pure: callers pass `kalshiOn` (kalshiDataEnabled()), so tests flip it without touching process.env.
export type VenueCopy = {
  /** Landing step 3 */
  step: [string, string];
  /** Landing FAQ answers that name a venue */
  placeAnswer: string;
  whoAnswer: (minAge: number | string, countries: string) => string;
  /** /about */
  aboutRead: string;       // the clause before ", <refresh words>." in step 1
  aboutIntro: string;
  aboutCover: string;
  /** /pricing "Do you place bets for me?" when trading is off */
  pricingPlace: string;
  /** Social card */
  ogAlt: string;
  tagline: string;
};

const POLY: VenueCopy = {
  step: ["Bet on Polymarket, or don't", "Like one? Tap through and place it yourself on Polymarket. Kismet never places bets for you."],
  placeAnswer: "No. Kismet shows bets; you decide and place them yourself on Polymarket, or not at all. The list is the same for everyone: it's market analytics, not advice.",
  whoAnswer: (a, c) => `Adults ${a}+ in the ${c}. Polymarket US isn't open in every state, so check your local rules before you bet.`,
  aboutRead: "We check every open Polymarket market",
  aboutIntro: "Kismet checks thousands of Polymarket bets",
  aboutCover: "Polymarket today. Kalshi later, once we have their permission to use the data.",
  pricingPlace: "No. Kismet never places orders. Each market links to Polymarket, where you decide and bet yourself.",
  ogAlt: "Kismet: the Polymarket bets most likely to win at each payout, where each chance comes from, and what $10 pays",
  tagline: "The Polymarket bets most likely to win.",
};

const KALSHI: VenueCopy = {
  step: ["Bet on Kalshi, or don't", "Like one? Tap through and place it yourself on Kalshi. Kismet never places bets for you."],
  placeAnswer: "No. Kismet shows bets; you decide and place them yourself on Kalshi (or Polymarket), or not at all. The list is the same for everyone: it's market analytics, not advice.",
  whoAnswer: (a, c) => `Adults ${a}+ in the ${c}. Whether you can use Kalshi, or Polymarket US, depends on where you live, so check your local rules before you bet.`,
  aboutRead: "We check every open Kalshi market",
  aboutIntro: "Kismet checks the open Kalshi bets",
  aboutCover: "Kalshi, with Polymarket as a second venue.",
  pricingPlace: "No. Kismet never places orders. Each market links to Kalshi (or Polymarket), where you decide and bet yourself.",
  ogAlt: "Kismet: the Kalshi bets most likely to win at each payout, where each chance comes from, and what $10 pays",
  tagline: "The Kalshi bets most likely to win.",
};

export const venueCopy = (kalshiOn: boolean): VenueCopy => (kalshiOn ? KALSHI : POLY);
