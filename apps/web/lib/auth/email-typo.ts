// A slip in the email address is the one sign-up mistake nobody can recover from: the confirmation goes nowhere and the person waits on
// "Check your email" (Dec 24). This spots the common slips on the big mail providers and offers the fix. It only ever suggests:
// the form asks once and sends whatever the person keeps.

/** The big providers, by the name before the first dot. Only these are ever suggested. */
const PROVIDERS = ["gmail", "yahoo", "hotmail", "outlook", "icloud"];
/** Real mail domains one slip away from a provider (mail.com, email.com and ymail.com are a letter from gmail): never "corrected". */
const REAL = new Set(["mail", "email", "ymail", "gmx", "live", "msn", "me", "mac", "aol", "proton", "protonmail", "pm", "hey", "fastmail", "googlemail", "rocketmail", "zoho", "yandex", "qq", "naver", "hmail", "inbox", ...PROVIDERS]);
/** Endings that are not real ones and are a slip of ".com". (".co" and ".cm" are real, so they count only after a provider's name.) */
const NOT_COM = new Set(["con", "cmo", "ocm", "comm", "coom", "vom", "xom", "cim", "copm", "c0m", "clm", "cpm", "comn"]);
const NEAR_COM = new Set(["co", "cm", "om"]);

/** One slip apart: one letter missing, extra or wrong, or two next to each other swapped. */
export function oneSlip(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const rest = (x: number, y: number) => a.slice(i + x) === b.slice(i + y);
  if (a.length === b.length) return rest(1, 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(2, 2));
  return a.length > b.length ? rest(1, 0) : rest(0, 1);
}

/** The address we think was meant, or null when this one looks fine (or isn't an address we can read). */
export function suggestEmail(email: string): string | null {
  // No ending at all on a big provider ("sam@gmail", easy on a phone, Dec 27): the ending is .com.
  const bare = /^([^\s@]+)@([a-z0-9-]+)$/i.exec(email.trim());
  if (bare) {
    const label = bare[2].toLowerCase();
    const meant = PROVIDERS.includes(label) ? [label] : !REAL.has(label) && label.length >= 4 ? PROVIDERS.filter((p) => oneSlip(label, p)) : [];
    return meant.length === 1 ? `${bare[1]}@${meant[0]}.com` : null;
  }
  const m = /^([^\s@]+)@([a-z0-9-]+)\.([a-z0-9.-]+)$/i.exec(email.trim());
  if (!m) return null;
  const [, name, rawLabel, rawEnd] = m;
  let label = rawLabel.toLowerCase(), end = rawEnd.toLowerCase();
  if (!REAL.has(label)) {
    const meant = label.length >= 4 ? PROVIDERS.filter((p) => oneSlip(label, p)) : [];
    if (meant.length === 1) label = meant[0];
  }
  if (NOT_COM.has(end) || (PROVIDERS.includes(label) && NEAR_COM.has(end))) end = "com";
  return label === rawLabel.toLowerCase() && end === rawEnd.toLowerCase() ? null : `${name}@${label}.${end}`;
}

/** An address the server will refuse, said in a way that names the problem. The server's own answer covers the email and the password in
 *  one line ("Enter a valid email and password."), which did not say which of the two to fix (Dec 27). null = nothing wrong we can see.
 *  Never stricter than the server: it only catches what cannot be an address at all. */
export const EMAIL_NO_ENDING = "That email address is missing its ending, like .com. Check it and try again.";
export const EMAIL_WRONG = "That email address doesn't look right. Check it and try again.";
export function emailProblem(email: string): string | null {
  const e = email.trim();
  if (!e) return null;   // an empty box is the browser's "fill this in"
  const at = e.lastIndexOf("@");
  if (at > 0 && at === e.indexOf("@") && !/\s/.test(e) && e.length > at + 1 && !e.slice(at + 1).includes(".")) return EMAIL_NO_ENDING;
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[^\s@.]{2,}$/.test(e) && e.length <= 254 ? null : EMAIL_WRONG;
}
