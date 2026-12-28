// The sign-in ended (signed out in another tab, or it ran out) with Kismet still open. A button then answered "Try again" or "Sign in to use this."
// with no way to do it (Dec 25). Every one of them ends in one of these two.

/** Heard by components/auth/SaveFailed.tsx: "You're signed out, so that wasn't saved. Log in". */
export const SIGNED_OUT_EVENT = "kismet:signed-out";

/** After a save the visitor can simply make again: true when it failed because the sign-in ended, and then the site-wide line has said so. */
export function saidSignedOut(res: Pick<Response, "status"> | null | undefined): boolean {
  if (res?.status !== 401) return false;
  window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
  return true;
}

/** After a button that leads somewhere (billing, a break, deleting the account): true when the sign-in ended, and then Log in is opening, which
 *  comes back to this page. */
export function wentToLogin(res: Pick<Response, "status"> | null | undefined): boolean {
  if (res?.status !== 401) return false;
  window.location.assign(loginAfterEnd());
  return true;
}

/** Log in, for a page whose sign-in ended under it (Dec 28). It comes back to this page as it is, with what follows the "?" (that was
 *  dropped), and says "You were signed out" (ended=1, as the middleware's own redirect does): the button the person tapped had just
 *  turned into a bare login form, with no reason given. */
export function loginAfterEnd(): string {
  return `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}&ended=1`;
}
