// F12: the morning digest email. Same flags for everyone with the same topics; plain wording, multipliers and
// percentages only (CLAUDE.md rule 6), the disclaimer, and a one-click unsubscribe (RFC 8058) on the optional mail.
import { closesIn, pct } from "@/lib/format";
import { multX } from "@/lib/card";
import { siteUrl, type Email } from "./index";
import { layout } from "./templates";

export const MAX_DIGEST_BETS = 5;

/** `pays` is the site's own payout text (lib/betFigures betQuote().paysText: after the fee, at the price the card shows). Without it
 *  the multiplier is worked out here from ask + fee, also after the fee: never the bare price. */
export interface DigestBet { id: string; title: string; outcome: string; ask: number; fee: number | null; pays?: string | null; win_prob: number; side_index: 0 | 1; closes_at: number; chance_line?: string; starts?: boolean }

export function paysOf(b: Pick<DigestBet, "ask" | "fee" | "pays">): string | null {
  if (b.pays) return b.pays;
  const cost = b.ask + (b.fee ?? 0);
  return cost > 0 && cost < 1 ? multX(1 / cost) : null;
}

const line = (b: DigestBet, now: number) =>
  `${b.title}${b.outcome ? `: ${b.outcome}` : ""}${paysOf(b) ? ` · pays ${paysOf(b)}` : ""} · ${b.chance_line ?? `won ${pct(b.win_prob)} before`}${b.closes_at ? ` · ${b.starts ? "starts" : "closes"} ${closesIn(b.closes_at, now)}` : ""}`;

export function digestEmail(i: { to: string; bets: DigestBet[]; unsubscribeUrl: string; now: number; timeZone?: string }): Email {
  const bets = i.bets.slice(0, MAX_DIGEST_BETS);
  // M2b: bets that carry a chance line are the home's ranked list (nothing validated): plain wording, no claim about price
  const plain = bets.length > 0 && bets.every((b) => b.chance_line);
  const subject = plain ? `Today on Kismet: the most likely ${bets.length === 1 ? "bet" : "bets"} at each payout` : `Today on Kismet: ${bets.length} ${bets.length === 1 ? "bet" : "bets"} priced below their win chance`;
  const NOTE = plain ? "These are the most likely winners at each payout. A chance is not a promise: any single bet can lose." : "Each one passed our checks: its price is below the win chance our history gives it. Live, those chances have run high (see Results). Any single bet can lose.";
  const HEAD = plain ? "Today's most likely bets in your topics" : "Today's best bets in your topics";
  const ALL = plain ? "See the full list" : "See all best bets";
  const base = layout(
    HEAD,
    [...bets.map((b) => line(b, i.now)), NOTE],
    { href: `${siteUrl()}/?view=flags`, label: ALL },
    i.unsubscribeUrl,
    "You get this morning email because you turned on the digest.",
    "Unsubscribe from the digest",
  );
  // one link per bet, after the heading: "Open in Kismet"
  const links = bets.map((b) => `<p style="margin:0 0 14px"><a href="${siteUrl()}/m/${encodeURIComponent(b.id)}?side=${b.side_index}" style="color:#8CCBFF">Open in Kismet</a></p>`);
  const html = base.html.replace(/<p style="margin:20px 0">/, `${links.join("\n")}\n<p style="margin:20px 0">`);
  const text = [
    HEAD, "",
    ...bets.flatMap((b) => [line(b, i.now), `Open in Kismet: ${siteUrl()}/m/${encodeURIComponent(b.id)}?side=${b.side_index}`, ""]),
    NOTE, "",
    `${ALL}: ${siteUrl()}/?view=flags`, "",
    `You get this morning email because you turned on the digest. Unsubscribe from the digest: ${i.unsubscribeUrl}`,
    base.text.split("\n").pop()!,
  ].join("\n");
  return { to: i.to, subject, html, text, unsubscribeUrl: i.unsubscribeUrl };
}
