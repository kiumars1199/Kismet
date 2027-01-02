// The search box asks at every letter. "tottenham" found their games, "tottenham h" to "tottenham hotspu" nothing, and "tottenham hotspur" found them again:
// a name Kalshi doesn't write is only known once it is whole (Dec 29). When nothing is found, the last words are finished as the name they begin.
import { fold, KNOWN_AS } from "@/lib/search/spelling";

const NAMES = [
  "today", "tonight", "tomorrow", "this weekend",
  ...Object.keys(KNOWN_AS), "world darts championship", "pdc darts", "north carolina state",
  "tottenham hotspur", "arsenal fc", "chelsea fc", "liverpool fc", "newcastle united", "west ham united", "leeds utd", "brighton and hove albion", "wolverhampton wanderers", "afc bournemouth", "nottm forest",
  "fc barcelona", "atletico madrid", "atletico de madrid", "athletic bilbao", "athletic club", "racing santander", "deportivo la coruna",
  "inter milan", "internazionale", "ac milan", "as roma", "ssc napoli", "juventus fc", "ss lazio", "hellas verona",
  "borussia dortmund", "borussia monchengladbach", "monchengladbach", "bayer leverkusen", "bayer 04 leverkusen", "fc bayern", "bayern munchen", "eintracht frankfurt", "werder bremen", "rb leipzig", "hamburger sv", "cologne",
  "sc freiburg", "vfb stuttgart", "vfl wolfsburg", "tsg hoffenheim", "fc augsburg", "union berlin", "olympique marseille", "olympique lyon", "as monaco",
];

/** `q` with its last words finished ("borussia d" → "borussia dortmund"), the longest start of a name first. undefined = they begin none. At least four
 *  letters, or three after other words ("football ton"). */
export function finished(q: string): string | undefined {
  const typed = fold(q).replace(/\s+/g, " ").trimStart();
  if (typed.length < 4) return undefined;
  for (let at = 0; at >= 0 && typed.length - at >= (at ? 3 : 4); at = typed.indexOf(" ", at) + 1 || -1) {
    const tail = typed.slice(at), name = NAMES.find((n) => n.length > tail.length && n.startsWith(tail));
    if (name) return typed.slice(0, at) + name;
  }
  return undefined;
}
