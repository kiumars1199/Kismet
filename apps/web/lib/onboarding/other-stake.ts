// The "Other $" box on onboarding's "How much do you usually bet?".
// It kept every digit typed and dropped the rest, so "7.50" became 750: a $7.50 bettor's usual bet was saved as $750, and that is
// the amount "Add to My bets" starts from (Dec 27). Dollars and cents are now taken as typed, as the same setting in Settings takes them.

/** What the box shows for what was typed: digits, one decimal point, at most 2 decimals and 6 whole digits ($999,999.99; Settings and
 *  My bets stop at $1,000,000). A "$" is skipped. A comma is the decimal point where the phone's number pad has no point (much of the
 *  world: "7,50" was still $750), and stays as typed; with three digits after it, it was a thousands comma and is skipped. */
export function otherStakeText(typed: string): string {
  const text = typed.replace(/[^\d.,]/g, "");
  const comma = text.lastIndexOf(",");
  // Points before that comma are thousands points ("1.000,50", pasted the European way): it was read as $1.00 (Jan 2).
  // Only a whole pasted amount has that shape; typed a key at a time the box has already stopped at "1.00", and nothing changes there.
  const pasted = /^(\d{1,3}(?:\.\d{3})+),(\d{0,2})$/.exec(text);
  if (pasted) return `${pasted[1].replace(/\./g, "").slice(0, 6)},${pasted[2]}`;
  if (comma >= 0 && !text.includes(".") && text.length - comma <= 3)
    return `${text.slice(0, comma).replace(/,/g, "").slice(0, 6)},${text.slice(comma + 1)}`;
  const clean = text.replace(/,/g, "");
  const at = clean.indexOf(".");
  if (at < 0) return clean.slice(0, 6);
  return `${clean.slice(0, at).slice(0, 6)}.${clean.slice(at + 1).replace(/\./g, "").slice(0, 2)}`;
}

/** The dollars that text stands for; 0 when it isn't an amount yet ("", ".", ","). */
export function otherStakeUsd(text: string): number {
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
