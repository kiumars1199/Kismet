// /llms.txt (T-281, llmstxt.org): a short Markdown guide to Kismet for AI assistants reading the site for a person.
// Public pages only; no market data. Assistants that need data use the MCP connector (OAuth, a paid plan).
import { DISCLAIMER } from "@/components/shell/Footer";
import { getStore } from "@/lib/data/store";
import { HIT_RATE_VS_PROFIT, siteProof } from "@/lib/proof";
import { SITE, llmsIntro, siteUrl } from "@/lib/site";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { CONNECTOR_PLANS_LINE } from "@/lib/connector-plan";

export const dynamic = "force-dynamic";


/** T-290 / T-hon1: the live record (the backtest priced at mids nobody could buy, so it is not quoted); nothing when the
 *  engine output isn't there (the guide still serves). */
async function record(): Promise<string> {
  try {
    const s = await getStore();
    const p = siteProof({ backtest: s.backtest, ledger: s.ledgerSummary, since: s.ledgerSince });
    return `\n## Live record, in one line\n\n${p.live}\n\nBasis: ${p.help}\n\n${HIT_RATE_VS_PROFIT}\n`;
  } catch {
    return "";
  }
}

export async function GET() {
  const u = siteUrl();
  const rec = await record();
  const body = `# ${SITE.name}

> ${llmsIntro(kalshiDataEnabled() ? "Kalshi" : "Polymarket")}

${DISCLAIMER}

## Public pages

- [How it works](${u}/about): where each chance comes from, what a payout means after the fee, and why ${SITE.name} never places bets
- [Track record](${u}/results): the live settled-bet record by rating, calibration, and our backtest (it used prices you couldn't actually get)
- [Pricing](${u}/pricing): Free, Pro and Premium
- [Terms](${u}/terms), [Privacy](${u}/privacy), [Refunds](${u}/refunds), [Disclaimer](${u}/disclaimer), [Contact](${u}/contact)
${rec}
## Use ${SITE.name} in an AI assistant (MCP)

- Server URL: ${u}/api/mcp (streamable HTTP, OAuth 2.1 sign-in with your ${SITE.name} account)
- Read-only tools: best_bets, search_markets, get_market, track_record, my_list
- Plans: ${CONNECTOR_PLANS_LINE}
- Setup steps for Claude, ChatGPT and Cursor: ${u}/account (signed in)

## For crawlers

Market data, bet lists and account pages need a signed-in account and aren't for automated reading. Training
crawlers are not allowed anywhere (see ${u}/robots.txt).
`;
  return new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
