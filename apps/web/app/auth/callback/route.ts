// OAuth / magic-link / sign-up confirmation / password-reset landing (docs/08, docs/14 §1): exchange the code for a session (HttpOnly cookies),
// record the 18+/Terms acceptance, then onboarding for new users or the `next` page (default Best bets).
import { fromSignup } from "@/lib/auth/from-signup";
import { NextResponse } from "next/server";
import { authEnabled, safeNext, sameOrigin, supabaseServer } from "@/lib/auth/server";
import { finishSignIn } from "@/lib/auth/finish";
import { RESET_PATH, markResetProof } from "@/lib/auth/password";
import { takeTerms } from "@/lib/auth/terms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  // token_hash: a sign-in link an admin emailed from /admin (no PKCE verifier in this browser); the hash is the credential.
  // Opening it only shows /auth/confirm, whose button POSTs it back here (audit, Dec 12): a link someone else made for THEIR
  // account can't sign this browser into it without a tap here, and an email scanner's GET doesn't use the link up.
  const tokenHash = url.searchParams.get("token_hash");
  if (!code && tokenHash && authEnabled()) {
    const q = new URLSearchParams({ token_hash: tokenHash, type: url.searchParams.get("type") ?? "", next: nextOf(url) });
    return NextResponse.redirect(new URL(`/auth/confirm?${q}`, url.origin), 303);
  }
  return land(url, url.searchParams);
}

/** Where a token_hash link goes after sign-in. Our own links say `next`. The Supabase email templates (lib/email/templates.ts) can only
 *  pass along the whole address we asked Supabase to come back to, as `redirect_to` (…/auth/callback?next=…): `next` is read from it,
 *  and only when that address is this site's own. Anything else is the default page. */
function nextOf(url: URL): string {
  const own = url.searchParams.get("next");
  if (own) return safeNext(own);
  // Supabase writes that address into the link as it is, not encoded again, so by the time it is read here it has been decoded once
  // too often: next=%2Fcheck%3Fm%3D1%26side%3D1 arrives as …/auth/callback?next=/check?m=1&side=1, and read as an address "&side=1"
  // is a parameter of its own. A bet checked before signing up came back on its other side (Jan 1). `next` is the only thing we put
  // in that address (and it is last), so a tail that already starts with "/" is the page, whole. A link that did encode the address
  // arrives with next still encoded ("%2F…") and is read the ordinary way.
  const written = url.searchParams.get("redirect_to") ?? "";
  try {
    const back = new URL(written);
    if (back.origin !== url.origin) return safeNext(null);
    const at = written.indexOf("?next=");
    const tail = at < 0 ? "" : written.slice(at + "?next=".length);
    return safeNext(tail.startsWith("/") ? tail : back.searchParams.get("next"));
  } catch { return safeNext(null); }
}

/** The /auth/confirm button. Same-origin only: a form on another site can't post a link here. */
export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!sameOrigin(req)) return NextResponse.redirect(new URL("/login?error=link", url.origin), 303);
  const form = await req.formData().catch(() => null);
  const p = new URLSearchParams();
  for (const k of ["token_hash", "type", "next", "accept"]) { const v = form?.get(k); if (typeof v === "string") p.set(k, v); }
  if (!p.get("token_hash")) return NextResponse.redirect(new URL("/login?error=link", url.origin), 303);
  return land(url, p);
}

async function land(url: URL, params: URLSearchParams) {
  const next = safeNext(params.get("next"));
  const go = (path: string) => NextResponse.redirect(new URL(path, url.origin), 303);
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  // Google sent them back with no code: they pressed Cancel there, or it refused (Jan 1). That read "That link didn't work… tap Email
  // link to get a new one" to someone who never asked for a link, on the Email link tab, and the page they were headed for was lost.
  // An expired emailed link (the one that changes an email address) comes back the same way, with error_code=otp_expired: that is a link.
  if (authEnabled() && !code && !tokenHash && params.get("error") && !params.get("error_code")?.startsWith("otp")) return go(`/${params.get("from") === "signup" ? "signup" : "login"}?error=google-back&next=${encodeURIComponent(next)}`);   // back to the page Google was started from
  if (!authEnabled() || (!code && !tokenHash)) return go("/login?error=link");

  const supabase = await supabaseServer();
  // The 18+ tick. It is kept in the browser that filled in the form (lib/auth/terms.ts); a link opened in another browser has none, so
  // /auth/confirm asks for it there and its form sends accept=on. Read only for an account that has never accepted (lib/auth/finish.ts).
  const ticked = params.get("accept") === "on";
  const termsAt = async () => (await takeTerms()) ?? (ticked ? new Date().toISOString() : null);
  const type = params.get("type");
  const otpType = type === "recovery" || type === "signup" || type === "email" ? type : "magiclink";
  let recovery = false;
  let user = null;
  // The account service itself failed (unreachable: no status, or 5xx): nothing is wrong with the link, and it can be opened again.
  // It said "That link didn't work... your email is confirmed: log in with your password", which may not be true then (Dec 26).
  let down = false;
  // By name: the client gives some of its own refusals status 500 too (a code opened in a browser that never asked for it), and those
  // are the link's fault. "Retryable" is no answer, or a 502/503/504; an API answer of 5xx is the service's own failure.
  // Held back, not refused (Jan 2): the account service answers 429 when too many links are tried at once. The link is not used up by
  // that, yet the page said it "may have expired or been used already" and sent them for a new one, which is one more try.
  let held = false;
  const failed = (error: { name?: string; status?: number; message: string }) => {
    if (error.status === 429) { held = true; console.error("[auth/callback] held back by the account service (429)", error.message); return; }
    if (!(error.name === "AuthRetryableFetchError" || (error.name === "AuthApiError" && (error.status ?? 0) >= 500))) return;
    down = true;
    console.error("[auth/callback] account service failed", error.status, error.message);
  };
  if (code) {
    const flowId = params.get("sb_flow_id") ?? undefined;
    const { data, error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    // auth-js marks the PKCE verifier it stored for resetPasswordForEmail ("…/recovery"): only a reset requested
    // in this same browser and opened from the email reads as a recovery. Google or a plain email link never does.
    if (!error) { user = data.user; recovery = (data as { redirectType?: string | null }).redirectType === "recovery"; } else failed(error);
  } else {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: otpType });
    if (!error) { user = data.user; recovery = otpType === "recovery"; } else failed(error);
  }
  if (!user && down) return go(fromSignup(`/login?error=unavailable&next=${encodeURIComponent(next)}`, params));
  // A sign-up confirmation opened in another browser still confirms the address (Supabase does that before it
  // redirects here); only this browser's session is missing. The "link" message says to log in with the password.
  // A password-reset link that failed gets its own message and no `next` (Dec 27): the general one says "tap Email link to get a new
  // one", and with next=/reset-password that sign-in landed on "this page works only right after you open a password-reset link",
  // whose button led back here. Round and round, with no way to a new password.
  // A reset link opened a second time by someone it already signed in (Jan 1): they tapped it, the mail app's browser was closed before
  // a password was set, and they tapped it again. Log in forwards anyone signed in, so they landed on Today with no word said and
  // still no password. The set-password page is theirs to see: it shows the form while this browser's proof lasts, and how to get a
  // new link after that.
  if (!user && next === RESET_PATH && (await supabase.auth.getUser().then((r) => !!r.data.user, () => false))) return go(RESET_PATH);
  // A code, not an emailed token, is Google's way back (or a link in the browser that asked for it): there is no "link in your email"
  // to speak of then, so it gets the plain "too many tries, wait a minute".
  const heldAs = tokenHash ? "held" : "rate";
  if (!user && held) return go(next === RESET_PATH ? `/login?error=${heldAs}` : fromSignup(`/login?error=${heldAs}&next=${encodeURIComponent(next)}`, params));
  if (!user) return go(next === RESET_PATH ? "/login?error=reset" : `/login?error=link&next=${encodeURIComponent(next)}`);

  // a password-reset link lands on the set-password page; the signed marker proves this browser just opened it
  if (recovery) {
    await markResetProof(user.id);
    return go(await finishSignIn(supabase, user, RESET_PATH, termsAt).then((to) => (to.startsWith("/login?error=") ? to : RESET_PATH)));
  }
  return go(fromSignup(await finishSignIn(supabase, user, next, termsAt), params));
}
