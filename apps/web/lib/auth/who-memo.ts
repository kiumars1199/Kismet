// The gate (middleware.ts) asks the account service "who is this?" on every request, and one page load is about sixteen requests: the page,
// its data, the three tabs loaded behind it, each list. Sixteen times the same question, each a round trip to another service that the
// request waits for before anything else happens (Dec 26: 26 such calls for one load of Today, counting the pages' own).
//
// The gate now remembers a "yes, this is <user>" for REMEMBER_MS, per session. Only the gate: every page and every save still asks for
// itself (lib/auth/server.ts getUser, lib/repo/server.ts withUser), so nothing is read or written on a remembered answer alone. What the
// gate decides from it is where to send a request (the account wall, the admin 404), and a session ended elsewhere (signed out
// everywhere on another device, the account deleted) is let through the gate for at most these 3 s more, to a page that then finds nobody
// there, as it did when that happened between the gate's question and the page's.
//
// Never remembered: "nobody", "no answer", an app token, a session whose token was renewed on this request (the browser still holds the old
// one until it reads the answer), and one within SPARE_MS of running out (the gate's question is what renews it). Edge-safe. Per instance.

export const REMEMBER_MS = 3_000;
/** A token this close to running out is asked about, so the gate renews it in good time. */
export const SPARE_MS = 60_000;
const MAX = 2_000;

const known = new Map<string, { user: unknown; until: number }>();
/** Test hook. */
export const _forgetWho = () => known.clear();

/** One string for the session this browser sent: its sign-in cookies (whole, or in numbered parts), names and values. null: it sent none. */
export const sessionKey = (cookies: readonly { name: string; value: string }[]): string | null =>
  cookies.filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name)).map((c) => `${c.name}=${c.value}`).sort().join(";") || null;

/** The user the gate verified for this session within the last REMEMBER_MS, or null. */
export function recall<T>(key: string | null, now = Date.now()): T | null {
  if (!key) return null;
  const hit = known.get(key);
  if (!hit) return null;
  if (hit.until <= now) { known.delete(key); return null; }
  return hit.user as T;
}

/** Remember a verified user. `expiresAt`: when the session's token runs out (seconds, as the account service gives it); unknown = not kept. */
export function keep(key: string | null, user: unknown, expiresAt: number | null | undefined, now = Date.now()): void {
  if (!key || !user || !expiresAt) return;
  const until = Math.min(now + REMEMBER_MS, expiresAt * 1000 - SPARE_MS);
  if (until <= now) return;
  if (known.size >= MAX) for (const [k, v] of known) if (v.until <= now) known.delete(k);
  if (known.size >= MAX) known.clear();
  known.set(key, { user, until });
}
