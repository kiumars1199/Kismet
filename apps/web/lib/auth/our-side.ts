// When our server answered with a fault and no words of its own (a 500 or 502 page): the person's connection is fine, so they are not
// sent to check it (Jan 2: every such fault said "Check your connection and try again."). One place, so the sign-up, log-in and
// new-password forms all say the same.
export const OUR_SIDE = "Something went wrong on our side. Try again in a moment.";
const CONNECTION = "Check your connection and try again.";

/** The words for a request that failed: the server's own when it sent some; for a 5xx without any, `fallback` with its "Check your
 *  connection…" ending swapped for OUR_SIDE; otherwise `fallback` as it is (no answer at all, an answer cut off half-way, or some other
 *  page in the way: the connection is still the likely cause). */
export async function failureWords(res: Response | null | undefined, fallback: string): Promise<string> {
  return ((await res?.json().catch(() => null)) as { error?: string } | null)?.error
    ?? (res && res.status >= 500 ? fallback.replace(CONNECTION, OUR_SIDE) : fallback);
}
