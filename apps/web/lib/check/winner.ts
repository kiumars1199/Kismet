// A team to win as people type it ("lakers over celtics", "will the colts win"), and whose bet it is. Shared by Check a bet and the Parlay search
// (lib/check/kalshi-find.ts) and All bets (lib/data/kalshi-index.ts). No data loading here.
import { kalshiSearchRank } from "@/lib/kalshiGame";
import type { ParsedQuery } from "@/lib/search/parse";
import type { Market } from "@/lib/types";
import { teamWords, wordsOf } from "./spread";

const WHO = new RegExp(String.raw`^(.+?)\s+(?:(?<safe>(?:to\s+)?(?:wins?\s+)?or\s+(?:to\s+)?(?:draws?|ties?)|double\s+chance|(?:will not|won[’']?t|not|doesn[’']?t|don[’']?t)\s+(?:to\s+)?lose(?:\s+(?:to|against))?)|(?<not>(?:will not|won[’']?t|not|doesn[’']?t|don[’']?t)\s+(?:to\s+)?(?:win|beat))|(?<beat>(?:to\s+)?(?:beats?|beating|defeats?|defeating|upsets?|upsetting|wins?\s+(?:over|against))|over)|(?<lose>(?:to\s+)?(?:loses?|losing)(?:\s+(?:to|against))?)|(?<cover>(?:to\s+)?covers?(?:\s+the\s+spread)?)|(?<win>(?:to\s+)?(?:wins?|winning)(?:\s+outright)?|outright|ml|m/l|money\s?line))(?:\s+(.*))?$`, "i");

/** What such a search asks for. `named`: the words before the verb; `near`: the last of them; `rest`: the search without the verb. */
export interface WinnerAsk { named: string[]; near: string; not: boolean; lose: boolean; cover: boolean; rest: string }
/** undefined = no such words, or something else after them ("colts win super bowl").
 *  "chelsea or draw", "won't lose", "double chance" found nothing: Kalshi sells that as No on the other team's win (Dec 27). */
export function winnerAsked(q: string, read: (s: string) => ParsedQuery): WinnerAsk | undefined {
  const m = WHO.exec(q.replace(/[?!.]+$/, "").trim());
  if (!m) return undefined;
  const { safe, beat, cover } = m.groups!, not = safe ?? m.groups!.not, lose = safe ?? m.groups!.lose, after = read(m[8] ?? ""), named = wordsOf(read(m[1]!).text.join(" ")), near = named.at(-1);
  if (!near || after.periods || (after.text.length > 0) !== !!beat && !(lose || not)) return undefined;
  return { named, near, not: !!not, lose: !!lose, cover: !!cover, rest: `${m[1]} ${m[8] ?? ""}` };
}

/** Is this the bet meant? `label`: the bet's Yes. "unclear" = the words before the verb name both teams ("bengals colts ml", "new york win"). */
export function winnerIs(m: Pick<Market, "kalshi_ticker" | "question">, label: string, { named, near, lose, cover }: WinnerAsk): boolean | "unclear" {
  const team = cover ? /^(.+?) wins? by /i.exec(label)?.[1] : label;
  if (!team || kalshiSearchRank(m) !== (cover ? 1 : 2) || /^(?:tie|draw)$/i.test(team)) return false;
  const { own, game, all } = teamWords(m, team), on = own.has(near);
  if (!on && !all.has(near)) return false;
  const both = (w: string) => game.filter((x) => x === w).length > 1;
  if (both(near)) return "unclear";
  if (named.some((w) => own.has(w) && !both(w)) && named.some((w) => all.has(w) && !own.has(w) && !both(w))) return "unclear";
  return on !== lose;
}
