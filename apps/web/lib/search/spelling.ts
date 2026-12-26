// How people type a name against how Kalshi and Polymarket write it (Dec 26): "jamarr chase" for Ja'Marr Chase, "cj stroud" for C.J. Stroud,
// "saint louis" for St. Louis, "atletico" for Atlético. Pure and small: both search indexes read it (lib/search/index.ts, lib/data/kalshi-index.ts).

/** QA-A #47: letters NFKD leaves whole, spelled out, so "Bodø" is "bodo" (not "bod", which prefix-matched "The Body"). */
const FOLD: Record<string, string> = { "ø": "o", "æ": "ae", "œ": "oe", "ß": "ss", "đ": "d", "ð": "d", "ł": "l", "þ": "th", "ı": "i" };
/** Lower case, without accents. */
export const fold = (s: string): string => {
  const l = s.toLowerCase();
  return /[^\x00-\x7f]/.test(l) ? l.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[øæœßđðłþı]/g, (c) => FOLD[c]!) : l;
};

const INITIALS = /\b[a-z](?:\.[a-z])+\b\.?/g;
/** "c.j. stroud" → "cj stroud". Lower case in, lower case out. */
export const joinInitials = (s: string): string => (s.includes(".") ? s.replace(INITIALS, (x) => x.replace(/\./g, "")) : s);

const SAINTS = "louis|john|joseph|mary|peter|paul|francis|thomas|bonaventure|cloud|kitts|lucia|gallen|pauli|etienne|patrick|gilloise|helens";
const ST = new RegExp(`\\bst\\.? (?=(?:${SAINTS})\\b)`), SAINT = new RegExp(`\\bsaint[ -](?=(?:${SAINTS})\\b)`);
/** "Ohio St.", "Jackson St": State, after a team's name. Not a saint: "at St. Olaf" follows no name, "Mount St. Mary" is in the list above. */
const STATE = new RegExp(`(?:^|[^a-z0-9])(?!(?:at|vs?|the|and|or|to|will|beat|beats|over|mount|not)\\b)[a-z]+[.)]? st\\b(?!\\.? (?:${SAINTS})\\b)`);
const NONE: string[] = [];
const MAYBE = /['’ʼ]|[a-z]\.[a-z]|\bst\b|\bsaint\b/i;   // most titles have none of these: one quick look for them
/** The words of a title as people may type them instead, for the index to hold beside the title's own. */
export function alsoTyped(title: string): string[] {
  if (!MAYBE.test(title)) return NONE;
  const s = fold(title);
  const out = (s.match(/[a-z0-9]+(?:['’ʼ][a-z0-9]+)+/g) ?? NONE).map((w) => w.replace(/['’ʼ]/g, ""));
  for (const w of s.match(INITIALS) ?? NONE) out.push(joinInitials(w));
  if (ST.test(s)) out.push("saint");
  if (SAINT.test(s)) out.push("st");
  if (STATE.test(s)) out.push("state");
  return out.length ? [...new Set(out)] : NONE;
}
