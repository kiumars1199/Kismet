// Dates and numbers as text, with the formatter kept (Dec 23). toLocaleString(locale, options) builds a new formatter on every call, which costs more than
// anything else on a card: All markets froze for about 0.7 s on a slow phone making a few hundred of them. Same text as toLocaleString, letter for letter
// (lib/intl.test.ts). A bad time zone throws a RangeError, as before.
const MAX = 400;   // one per (format, zone); a server sees many zones
const dates = new Map<string, Intl.DateTimeFormat>();
const numbers = new Map<string, Intl.NumberFormat>();

function kept<T>(map: Map<string, T>, locale: string, opts: object | undefined, make: () => T): T {
  const key = `${locale}|${opts ? JSON.stringify(opts) : ""}`;
  let f = map.get(key);
  if (!f) {
    f = make();
    if (map.size >= MAX) map.clear();
    map.set(key, f);
  }
  return f;
}

/** `d.toLocaleString(locale, opts)` / `d.toLocaleDateString(locale, opts)` for options that name what to show (or, with only a zone, the date). */
export const dateText = (d: Date, opts: Intl.DateTimeFormatOptions, locale = "en-US"): string =>
  Number.isNaN(d.getTime()) ? "Invalid Date" : kept(dates, locale, opts, () => new Intl.DateTimeFormat(locale, opts)).format(d);

/** A plain day from our own files, as people write it: "2026-11-22" → "Nov 22, 2026". */
export const dayText = (iso: string): string => dateText(new Date(`${iso}T00:00:00Z`), { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** `n.toLocaleString("en-US", opts)`. */
export const numberText = (n: number, opts?: Intl.NumberFormatOptions): string =>
  kept(numbers, "en-US", opts, () => new Intl.NumberFormat("en-US", opts)).format(n);
