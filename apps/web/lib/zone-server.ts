// T-288: the zone and clock for this request's server render (lib/zone.ts). Root layout passes them to <ClockProvider>.
import "server-only";
import { cookies, headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { TZ_COOKIE, TZ_HEADER, pickZone } from "./zone";
import { holdsSession } from "@/lib/auth/service-down";

/** `zone`: the zone to render in (cookie, else Vercel header, else null); `saved`: the cookie's own zone, if any. */
export async function requestClock(): Promise<{ zone: string | null; saved: string | null }> {
  try {
    const [c, h] = await Promise.all([cookies(), headers()]);
    const cookie = c.get(TZ_COOKIE)?.value;
    return { zone: pickZone(cookie, h.get(TZ_HEADER)), saved: pickZone(cookie, null) };
  } catch (e) {
    unstable_rethrow(e);   // T-295: Next's "this route is dynamic" signal must reach Next, or a page would prerender
    return { zone: null, saved: null };   // outside a request (tests)
  }
}

export const requestZone = async (): Promise<string | null> => (await requestClock()).zone;

/** T-295: whether this request carries a Supabase session cookie (`sb-…`), so the server render of the header can
 *  start in the right state before /api/me answers. A prerendered page has no cookies: false. Only a hint (an expired
 *  cookie still counts); every gate checks the session itself. */
export async function hasSessionCookie(): Promise<boolean> {
  try {
    // The session cookie itself, by the rule the middleware and /api/me use (Jan 2). Any "sb-" cookie counted, and asking for an email
    // link or a password reset leaves one (sign-in in progress, kept for over a year): a visitor with no account then got the signed-in
    // shell on every page that is built per request: member links in the footer, account calls that were refused, a slower first paint.
    return holdsSession((await cookies()).getAll().map((c) => c.name));
  } catch (e) {
    unstable_rethrow(e);
    return false;
  }
}

/** The nonce of this request's script policy (middleware.ts), for a script the layout writes itself. None on a prerendered page, whose policy needs none. */
export async function scriptNonce(): Promise<string | undefined> {
  try {
    return /'nonce-([^']+)'/.exec((await headers()).get("content-security-policy") ?? "")?.[1];
  } catch (e) {
    unstable_rethrow(e);
    return undefined;
  }
}
