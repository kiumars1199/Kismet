// F12: the morning digest email. Same flags for everyone with the same topics; plain wording, multipliers and
// percentages only (CLAUDE.md rule 6), the disclaimer, and a one-click unsubscribe (RFC 8058) on the optional mail.
import { gameTime, pct } from "@/lib/format";
import { validZone } from "@/lib/zone";
import { multX } from "@/lib/card";
import { siteUrl, type Email } from "./index";
import { esc, layout } from "./templates";

export const MAX_DIGEST_BETS = 5;

/** `pays` is the site's own payout text (lib/betFigures betQuote().paysText: after the fee, at the price the card shows). Without it
 *  the multiplier is worked out here from ask + fee, also after the fee: never the bare price. */
export interface DigestBet { id: string; title: string; outcome: string; ask: number; fee: number | null; pays?: string | null; win_prob: number; side_index: 0 | 1; closes_at: number; chance_line?: string; starts?: boolean }

export function paysOf(b: Pick<DigestBet, "ask" | "fee" | "pays">): string | null {
  if (b.pays) return b.pays;
  const cost = b.ask + (b.fee ?? 0);
  return cost > 0 && cost < 1 ? multX(1 / cost) : null;
}

const name = (b: DigestBet) => `${b.title}${b.outcome ? `: ${b.outcome}` : ""}`;
// the time itself, with its zone: "starts 2h" was wrong for anyone who opened the email later (Dec 25)
const facts = (b: DigestBet, now: number, zone: string) =>
  [paysOf(b) && `pays ${paysOf(b)}`, b.chance_line ?? `won ${pct(b.win_prob)} before`, b.closes_at && `${b.starts ? "starts" : "closes"} ${gameTime(b.closes_at, now, zone, true)}`].filter(Boolean).join(" · ");
const href = (b: DigestBet) => `${siteUrl()}/m/${encodeURIComponent(b.id)}?side=${b.side_index}`;

/** One bet: a box that is one link, its name first. (Dec 25: the names were plain text, and five links that all read "Open in Kismet" stood below the list.) */
const box = (b: DigestBet, now: number, zone: string) =>
  `<a href="${esc(href(b))}" style="display:block;margin:0 0 10px;padding:12px 16px;border:1px solid #212A36;border-radius:12px;background:#11161F;text-decoration:none">
<span style="display:block;color:#8CCBFF;font-weight:600">${esc(name(b))}</span>
<span style="display:block;margin-top:4px;color:#A0AAB8;font-size:14px">${esc(facts(b, now, zone))}</span></a>`;

export function digestEmail(i: { to: string; bets: DigestBet[]; unsubscribeUrl: string; now: number; timeZone?: string; topics?: boolean }): Email {
  const bets = i.bets.slice(0, MAX_DIGEST_BETS), zone = validZone(i.timeZone) ?? "America/New_York";
  // M2b: bets that carry a chance line are the home's ranked list (nothing validated): plain wording, no claim about price
  const plain = bets.length > 0 && bets.every((b) => b.chance_line);
  const subject = plain ? `Today on Kismet: the most likely ${bets.length === 1 ? "bet" : "bets"} at each payout` : `Today on Kismet: ${bets.length} ${bets.length === 1 ? "bet" : "bets"} priced below their win chance`;
  const NOTE = plain ? "These are the most likely winners at each payout. A chance is not a promise: any single bet can lose." : "Each one passed our checks: its price is below the win chance our history gives it. Live, those chances have run high (see Results). Any single bet can lose.";
  // "in your topics" only to someone who picked some: without any, the list is from every topic (Dec 25)
  const HEAD = `Today's ${plain ? "most likely" : "best"} bets${i.topics ? " in your topics" : ""}`;
  const WHY = "You get this because you turned on the morning email.", STOP = "Unsubscribe";
  const ALL = plain ? "See the full list" : "See all best bets";
  const base = layout(HEAD, [NOTE], { href: `${siteUrl()}/?view=flags`, label: ALL }, i.unsubscribeUrl, WHY, STOP);
  const html = base.html.replace("</h1>", () => `</h1>\n${bets.map((b) => box(b, i.now, zone)).join("\n")}`);
  const text = [
    HEAD, "",
    ...bets.flatMap((b) => [`${name(b)} · ${facts(b, i.now, zone)}`, `Open in Kismet: ${href(b)}`, ""]),
    NOTE, "",
    `${ALL}: ${siteUrl()}/?view=flags`, "",
    `${WHY} ${STOP}: ${i.unsubscribeUrl}`,
    base.text.split("\n").pop()!,
  ].join("\n");
  return { to: i.to, subject, html, text, unsubscribeUrl: i.unsubscribeUrl };
}
