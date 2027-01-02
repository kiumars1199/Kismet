// Owner values from config/site.json (docs/14). Empty strings render as [[PLACEHOLDER]]; never invented.
import raw from "../../../config/site.json";

export const site = raw;

/** The owner's value, or a visible placeholder like [[SUPPORT_EMAIL]]. */
const ph = (value: string | undefined | null, name: string) => (value && value.trim()) || `[[${name}]]`;

export const SITE = {
  name: site.name || "Kismet",
  supportEmail: ph(site.support_email, "SUPPORT_EMAIL"),
  operator: ph(site.legal.operator_names, "OPERATOR_NAMES"),
  operatorType: site.legal.operator_type,
  state: ph(site.legal.governing_state, "GOVERNING_STATE"),
  address: site.legal.mailing_address.trim() || null,
  refundPolicy: site.legal.refund_policy.trim(),
  responseTime: ph(site.legal.response_time, "RESPONSE_TIME"),
  minAge: site.legal.min_age,
  countries: site.legal.countries,
  lastUpdated: ph(site.legal.last_updated, "LAST_UPDATED"),
  domain: ph(site.domain, "DOMAIN"),
  prices: site.prices_usd,
};

/** Canonical origin for metadata, sitemap and robots. */
export const siteUrl = () =>
  (process.env.NEXT_PUBLIC_SITE_URL || (site.domain ? `https://${site.domain.replace(/^https?:\/\//, "")}` : "http://localhost:3000")).replace(/\/$/, "");

/** What Kismet does, in one plain sentence, with the footer's disclaimer: the line under the link in a search result or a shared link,
 *  for every page without its own (app/layout.tsx). No one venue named: it is every page's fallback. */
export const SITE_DESCRIPTION = "Kismet shows which Kalshi and Polymarket bets are most likely to win, with each bet's chance and what $10 pays. Market analytics, not financial advice. 18+.";

/** What an assistant tells a person Kismet is: the front page's own description (app/page.tsx), for /llms.txt, not the old trader wording ("shows
 *  prediction-market traders which contracts are priced below their estimated win chance… crossing the spread": Dec 24). No promise in it. */
export const llmsIntro = (venue: "Kalshi" | "Polymarket") =>
  `${SITE.name} is for people placing a bet or two, not traders. It lists the open ${venue} bets most likely to win at each payout, with each bet's ` +
  `chance to win, where that chance comes from, and what $10 pays after the fee. The list is the same for everyone; ${SITE.name} gives no ` +
  "personal advice, places no bets and holds no money. Any single bet can lose.";
