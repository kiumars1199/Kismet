// The "Other $" box on onboarding's "How much do you usually bet?".
// It kept every digit typed and dropped the rest, so "7.50" became 750: a $7.50 bettor's usual bet was saved as $750, and that is
// the amount "Add to My bets" starts from (Dec 27). Dollars and cents are now taken as typed, as the same setting in Settings takes them.

/** What the box shows for what was typed: digits, one decimal point, at most 2 decimals and 6 whole digits ($999,999.99; Settings and
 *  My bets stop at $1,000,000). A "$" or a thousands comma is skipped. */
export function otherStakeText(typed: string): string {
  const clean = typed.replace(/[^\d.]/g, "");
  const at = clean.indexOf(".");
  if (at < 0) return clean.slice(0, 6);
  return `${clean.slice(0, at).slice(0, 6)}.${clean.slice(at + 1).replace(/\./g, "").slice(0, 2)}`;
}

/** The dollars that text stands for; 0 when it isn't an amount yet ("", "."). */
export function otherStakeUsd(text: string): number {
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
