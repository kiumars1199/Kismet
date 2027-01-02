/** Does an alert's tap open My bets, not a bet's own page? "Your week" is about them all, and a parlay kept in My bets ("kalshi-<ticker>") has no page. Pure, client-safe. */
export const opensMyBets = (market_id: string): boolean => market_id === "weekly" || /^(own|combo|kalshi)-/.test(market_id);
