/** Google started from "Create your free account" (`from=signup`, app/api/auth/google) goes back there when it ends on "tick the box"
 *  or "try again in a moment", as it does when it is cancelled. Other endings (sign-ups paused, a link that failed) belong on Log in. */
export const fromSignup = (to: string, params: URLSearchParams): string =>
  params.get("from") === "signup" && /^\/login\?error=(terms|unavailable)(&|$)/.test(to) ? `/signup${to.slice("/login".length)}` : to;
