// The 18+/Terms tick has to survive the email or Google round trip: a short-lived HttpOnly cookie set when
// the user submits the sign-in form, consumed by /auth/callback (stored as profiles.accepted_terms_at).
import { cookies } from "next/headers";
import { COOKIE_OPTIONS } from "./server";

export const TERMS_COOKIE = "me_terms";

export async function rememberTerms() {
  (await cookies()).set(TERMS_COOKIE, new Date().toISOString(), { ...COOKIE_OPTIONS, maxAge: 60 * 60 });
}

/** The time the box was ticked, if it was in this browser within the last hour. Clears the cookie. */
export async function takeTerms(): Promise<string | null> {
  const jar = await cookies();
  const v = jar.get(TERMS_COOKIE)?.value ?? null;
  if (v) jar.delete(TERMS_COOKIE);
  return termsTime(v);
}

/** The stored acceptance time from the cookie's value (audit, Dec 12): the visitor can edit the cookie, so only a time within the last
 *  hour (a minute of clock skew allowed) is taken, written back in our own format; anything else (a date in 1990 or next year, junk) is null. */
export function termsTime(v: string | null | undefined, now = Date.now()): string | null {
  if (!v || v.length > 40) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) && t <= now + 60_000 && t >= now - 60 * 60_000 ? new Date(t).toISOString() : null;
}
