// "No answer" from the account service is not "signed out" (Dec 26). Shared by the places that ask it who is there.

/** The account service itself failed: no answer at all, a 502/503/504 ("retryable"), or its own 5xx. By name: the client gives some of
 *  its own refusals a 5xx status too, and a session that really ended answers 4xx. */
export const authDown = (e: { name?: string; status?: number } | null | undefined): boolean =>
  !!e && (e.name === "AuthRetryableFetchError" || (e.name === "AuthApiError" && (e.status ?? 0) >= 500));

/** This browser sent a sign-in session cookie (Supabase's `sb-<project>-auth-token`, whole or in numbered parts). The sign-in-in-progress
 *  cookie (`…-code-verifier`) is not one: that visitor may have no account. middleware.ts hadSession() is this same function. */
export const holdsSession = (cookieNames: readonly string[]): boolean => cookieNames.some((n) => /^sb-.+-auth-token(\.\d+)?$/.test(n));

/** The names of this browser's sign-in session cookies (whole, or in numbered parts), from its Cookie header: what Sign out removes
 *  itself when the account service could not be asked to (app/api/auth/signout/route.ts). */
export const sessionCookies = (header: string | null): string[] =>
  (header ?? "").split(";").map((c) => c.split("=")[0]!.trim()).filter((n) => holdsSession([n]));
