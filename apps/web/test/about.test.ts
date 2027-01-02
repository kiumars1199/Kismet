// /about (owner, Dec 7): the plain "How it works" explainer, not a second front page. No hero form, sample bets, counters, results
// numbers or plan cards; one button to /signup, links to /pricing and /results; the risk note; no banned words; venue named by the switch.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bannedHits } from "@/lib/banned";
import { RISK_NOTE } from "@/components/trade/RiskNote";

const render = async () => {
  const { default: Page } = await import("@/app/about/page");
  return renderToStaticMarkup(Page() as ReactElement);
};
const textOf = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("/about explainer", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  for (const on of ["true", "false"]) {
    it(`switch ${on === "true" ? "on (Kalshi)" : "off (Polymarket)"}: short explainer, one sign-up button, no front-page parts`, async () => {
      vi.stubEnv("KALSHI_DATA_PERMISSION", on);
      const h = await render();
      const text = textOf(h);
      const venue = on === "true" ? "Kalshi" : "Polymarket";
      expect(h.match(/<h1/g)).toHaveLength(1);
      expect(text).toContain("How it works");
      expect(text).toContain(`after ${venue}'s fee`);
      // Jan 2: the first sentence says what the venue is before it says what Kismet does with it, as the home page does
      expect(text).toContain(`${on === "true" ? "Kalshi is a US site" : "Polymarket is a site"} where you bet on sports and events. Kismet lists its bets most likely to win today`);
      expect(text).toContain("Kismet never places bets");
      expect(text).toContain(`bet yourself on ${venue}, with your own ${venue} account`);   // Jan 2: no page said an account there is needed
      expect(text).toContain(RISK_NOTE);
      expect(h).toContain('href="/signup"');
      expect(h).toContain('href="/pricing"');
      expect(h).toContain('href="/results"');
      expect(h.match(/<a [^>]*href="\/signup"/g)).toHaveLength(1);
      for (const gone of ["data-plans", "data-row", "data-testid=\"bet-card\"", "<dl", "<form", "Continue with Google", "welcome-", "proof-line"]) expect(h, gone).not.toContain(gone);
      expect(text.length, "short").toBeLessThan(1900);
      expect(bannedHits(text, { counts: true })).toEqual([]);
    });
  }
});
