// Where a visitor who is ALREADY signed in is sent on, from a place that only forwards them: the "Check your email" tab once the link
// was opened elsewhere, and the sign-up and log-in pages when someone signed in lands on them (Back, or an old link). Shared by the
// browser and the server, so it imports nothing.

/** Only ever a path on this site (the page already checked it on the server; this is the same rule again, cheaply). */
export const onSite = (next: string) => (/^\/(?![/\\])/.test(next) ? next : "/");

/** Where this tab goes. A plan picked before sign-up comes back as /pricing?start=<plan>, which opens that plan's checkout by itself.
 *  The tab that opened the email link has already done that, and may still be on the payment page: a second payment page here could be
 *  paid as well. So this tab goes to Pricing with nothing started; the plan button is there if they want it. */
export function calmDestination(next: string): string {
  const to = onSite(next);
  const [path, query = ""] = to.split("?");
  if (path !== "/pricing" || !query) return to;
  const q = new URLSearchParams(query.split("#")[0]);
  if (!q.has("start")) return to;
  q.delete("start");
  const rest = q.toString();
  return rest ? `/pricing?${rest}` : "/pricing";
}
