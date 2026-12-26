// A request to the account service or the database, as the signed-in visitor, that ends (Dec 26). Nothing limited these: a service that
// took the request and never answered kept the page, or the button, waiting for as long as the host allowed. Cut off, the request fails
// the way "no answer" does, and every place that asks already says what it says for that ("Sign-in isn't available right now", "try
// again", the error page): lib/auth/service-down.ts, lib/db-retried.ts. Edge-safe: middleware.ts uses it too.

/** The account service ("who is this?", a new session token): it answers in a fraction of a second when it answers. */
export const AUTH_WAIT_MS = 5_000;
/** What a person asked it to do (sign up, an email link, a password reset, log in, a code from an email or Google). It answers only once the email
 *  is handed over, which can take longer than 5 s, and a code works once: cut off, the page would say "not available" for something that was done.
 *  Under the 25 s the page itself waits (lib/fetchEnds.ts). */
export const ACTION_WAIT_MS = 20_000;
/** The database: its own limit for a signed-in visitor's query is 8 s, so no answer that was coming is cut off. */
export const SERVICE_WAIT_MS = 8_000;
/** After "who is this?" got no answer in time, that visitor's next asks fail at once for this long. One page load asks several times
 *  (the gate, then the page, then Log in after the redirect, each twice): waiting out each one took 40 s to say "not available right
 *  now". Per visitor (by their session token), so one slow answer never turns anyone else away. Per server instance. */
export const GIVE_UP_FOR_MS = 10_000;

const gaveUp = new Map<string, number>();   // session token → until (ms)
const stopped = (why: string) => new DOMException(why, "AbortError");
const addressOf = (input: Parameters<typeof fetch>[0]): string => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
/** Test hook. */
export const _forget = () => gaveUp.clear();

/** fetch, stopped after AUTH_WAIT_MS or ACTION_WAIT_MS (account service) or SERVICE_WAIT_MS (anything else). Stopped as an abort ("AbortError"): the
 *  database client does not repeat an aborted read (it repeats a lost one for 7 s more), and the account client reports it as no answer.
 *  A signal the caller passed still stops it too. */
export const fetchThatEnds = (now: () => number = Date.now): typeof fetch => async (input, init) => {
  const url = addressOf(input);
  const auth = /\/auth\/v1\//.test(url);
  // "who is this?" only: there the token is the visitor's own. (A new session token is asked for with the site's key, the same for everyone.)
  const asks = (init?.method ?? "GET").toUpperCase() === "GET" || /[?&]grant_type=refresh_token(&|$)/.test(url);   // what every page load asks
  const who = /\/auth\/v1\/user(\?|$)/.test(url) && (init?.method ?? "GET").toUpperCase() === "GET" ? new Headers(init?.headers).get("authorization") : null;
  if (who && (gaveUp.get(who) ?? 0) > now()) throw stopped("The account service did not answer a moment ago");

  const stop = new AbortController();
  const outer = init?.signal;
  if (outer?.aborted) stop.abort(outer.reason);
  else outer?.addEventListener("abort", () => stop.abort(outer.reason), { once: true });
  let late = false;
  const timer = setTimeout(() => { late = true; stop.abort(stopped("The request was not answered in time")); }, !auth ? SERVICE_WAIT_MS : asks ? AUTH_WAIT_MS : ACTION_WAIT_MS);
  try {
    return await fetch(input, { ...init, signal: stop.signal });
  } catch (e) {
    if (late && who) {
      if (gaveUp.size > 500) for (const [k, until] of gaveUp) if (until <= now()) gaveUp.delete(k);
      if (gaveUp.size > 500) gaveUp.clear();
      gaveUp.set(who, now() + GIVE_UP_FOR_MS);
    }
    throw e;
  } finally {
    clearTimeout(timer);   // the answer has started (or it failed): nothing left running after the request
  }
};
