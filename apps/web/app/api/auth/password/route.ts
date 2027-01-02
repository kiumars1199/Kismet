// Email + password (docs/08): POST { action: "signup" | "signin", email, password, accept, next }.
// Sign-up sends a confirmation email (Supabase "Confirm email" must be on: a sign-up that comes back with a session
// is refused, so nobody can claim an address, an admin one included, without opening its inbox). Sign-in runs the
// same steps as the email-link callback (lib/auth/finish.ts). Answers never say whether an address has an account.
import { z } from "zod";
import { guard } from "@/lib/abuse";
import { isAdminEmail } from "@/lib/admin/core";
import { finishSignIn } from "@/lib/auth/finish";
import { BLANK_PASSWORD, PASSWORD_MAX, PASSWORD_MIN, Password, blankPassword, perEmail } from "@/lib/auth/password";
import { ADDRESS_REFUSED, addressRefused, emailRefused } from "@/lib/auth/refused";
import { EMAIL_WRONG } from "@/lib/auth/email-typo";
import { authEnabled, safeNext, sameOrigin, supabaseAdmin, supabaseServer } from "@/lib/auth/server";
import { rememberTerms, takeTerms } from "@/lib/auth/terms";
import { readJson, TOO_LARGE, tooLarge } from "@/lib/body";
import { DEMO_MODE } from "@/lib/config";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A page address too long to carry is not a reason to refuse the sign-in (Jan 1): the whole form was turned down, and the person read
// "Enter a valid email…" about an email that was fine, on every try. They are signed in and land on Today instead.
const LongNextIsHome = z.string().max(512).optional().catch(undefined);
const Body = z.object({
  action: z.enum(["signup", "signin"]),
  email: z.email().max(254),
  password: Password,
  accept: z.boolean().optional(),
  next: LongNextIsHome,
}).strict();

const WRONG = "Wrong email or password.";
/** The password is the part that was turned down, and not for being short (Jan 2: one too long, which a pasted one can be past the
 *  form's own limit, was answered "Enter a valid email and password.", about an email that was fine). */
const passwordRefused = (issues: readonly { path: readonly PropertyKey[] }[]) => issues.some((i) => i.path[0] === "password");
// Logging in, no account can have such a password: it is simply the wrong one (the length rule is for a new password).
const PASSWORD_WRONG = `That password can't be used. Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`;

/** The account service itself failed: it could not be reached (no status) or answered 5xx. Not the visitor's doing, so it is said so.
 *  Log in used to answer "Wrong email or password." (people reset a password that was right) and Sign up "Check your email" for an email
 *  that was never sent (Dec 26). */
const serviceFailed = (error: { status?: number } | null | undefined) => !!error && (!error.status || error.status >= 500);
const DOWN_SIGNUP = "Couldn't create your account just now. It's us, not you. Try again in a minute.";
const DOWN_SIGNIN = "Couldn't log you in just now. It's us, not your password. Try again in a minute.";

// Logging in before the email is confirmed. It said only "open the link we sent you": a dead end when that email is lost (Dec 24).
// The "Email link" tab on the same page sends a new one, which signs in and confirms the address.
const UNCONFIRMED = "Confirm your email first: open the link we sent you. Can't find it? Tap \"Email link\" below to get a new one.";

export async function POST(req: Request) {
  if (!authEnabled()) return Response.json({ error: "Accounts are not set up yet" }, { status: 503 });
  if (!sameOrigin(req)) return Response.json({ error: "Bad origin" }, { status: 403 });
  const refused = await guard(req, "auth_ip");   // BotID + 15/min per IP
  if (refused) return refused;
  const raw = await readJson(req, 4_096);
  if (raw === TOO_LARGE) return tooLarge();
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    const short = typeof (raw as { password?: unknown })?.password === "string" && ((raw as { password: string }).password.length < 8);
    return Response.json({ error: short ? "Use at least 8 characters for the password." : emailRefused(parsed.error.issues) ? EMAIL_WRONG : passwordRefused(parsed.error.issues) ? ((raw as { action?: unknown })?.action === "signin" ? WRONG : PASSWORD_WRONG) : "Enter a valid email and password." }, { status: 400 });
  }
  const { action, password, accept } = parsed.data;
  const email = parsed.data.email.trim().toLowerCase();
  const next = safeNext(parsed.data.next);
  const supabase = await supabaseServer();

  if (action === "signup") {
    if (blankPassword(password)) return Response.json({ error: BLANK_PASSWORD }, { status: 400 });
    if (accept !== true) return Response.json({ error: "Tick the box to confirm you're 18 or older and agree to the Terms." }, { status: 400 });
    const limited = await perEmail("auth_email", email, "sign-up emails");   // sends an email, like a magic link
    if (limited) return limited;
    const open = (await getSettings()).signups_open || isAdminEmail({ email, verified: true }, process.env.ADMIN_EMAILS, DEMO_MODE);
    if (!open) return Response.json({ error: "New sign-ups are paused right now. If you have an account, log in." }, { status: 403 });
    const origin = new URL(req.url).origin;
    const { data, error } = await supabase.auth.signUp({
      email, password, options: { emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (data?.session) {   // "Confirm email" is off in Supabase: fail closed, nobody gets an unverified account
      console.error("[auth/password] sign-up returned a session: turn on Confirm email in Supabase Auth");
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      if (data.user) await supabaseAdmin().auth.admin.deleteUser(data.user.id).catch(() => {});
      return Response.json({ error: "Sign-up with a password isn't available right now. Use the email link." }, { status: 503 });
    }
    if (error && error.status === 429) return Response.json({ error: "Too many tries. Wait a minute and try again." }, { status: 429 });
    // The address itself was refused (a domain that takes no mail; Jan 1). It fell through to "Check your email", and they waited for
    // an email that was never sent. What it can tell about accounts is next to nothing (lib/auth/refused.ts).
    if (addressRefused(error)) return Response.json({ error: ADDRESS_REFUSED }, { status: 400 });
    if (error && /password/i.test(error.message)) return Response.json({ error: "Choose a stronger password (at least 8 characters, not a common one)." }, { status: 400 });
    if (error) console.error("[auth/password] sign-up", error.status, error.message);
    if (serviceFailed(error)) return Response.json({ error: DOWN_SIGNUP }, { status: 503 });
    // any other refusal is logged, never shown: same answer
    // An existing address gets the same answer (Supabase sends nothing new), so this can't probe for accounts.
    // But "Check your email, open the link we sent" then waited for an email that never came: someone who forgot they had an account was
    // stuck (Dec 27). Supabase marks that case by a user with no identities. They are sent a sign-in link, the one the Email link tab
    // sends: the answer on screen stays the same for everyone, and the link in their inbox signs them in. The password typed here is
    // not set on the account. Counted in this address's email budget above (auth_email). A failure is logged, never shown: same answer.
    if (!error && data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      const sent = await supabase.auth.signInWithOtp({
        email, options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
      }).catch((e: unknown) => ({ error: { status: 0, message: String(e) } }));
      if (sent.error) console.error("[auth/password] sign-up for an existing account: link not sent", sent.error.status, sent.error.message);
    }
    await rememberTerms();
    return Response.json({ ok: true, confirm: true });
  }

  const limited = await perEmail("auth_password", email, "sign-in tries");
  if (limited) return limited;
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") return Response.json({ error: UNCONFIRMED }, { status: 403 });
    if (error?.status === 429) return Response.json({ error: "Too many tries. Wait a minute and try again." }, { status: 429 });
    if (serviceFailed(error)) { console.error("[auth/password] sign-in", error?.status, error?.message); return Response.json({ error: DOWN_SIGNIN }, { status: 503 }); }
    return Response.json({ error: WRONG }, { status: 401 });
  }
  const to = await finishSignIn(supabase, data.user, next, async () => (accept ? new Date().toISOString() : takeTerms()));
  return Response.json({ ok: !to.startsWith("/login?error="), to });
}
