// One tap to finish an emailed sign-in link (audit, Dec 12). /auth/callback sends a token_hash link here; the button POSTs it back,
// same-origin only. Opening the link alone signs nobody in: a link made for someone else's account, or an email scanner, does nothing.
import { cookies } from "next/headers";
import Link from "next/link";
import { btnPrimary } from "@/components/kit/classes";
import { SubmitOnce } from "@/components/auth/SubmitOnce";
import { getMe, safeNext } from "@/lib/auth/server";
import { TERMS_COOKIE, termsTime } from "@/lib/auth/terms";

export const metadata = { title: "Finish signing in", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => { const v = sp[k]; return typeof v === "string" ? v.slice(0, 512) : ""; };
  const tokenHash = one("token_hash");
  // The 18+ box was ticked in the browser that asked for the email, and is remembered only there. The email's link often opens in
  // another one (the Gmail app's, or Safari after signing up inside TikTok): there the box is asked for here, or a new account was
  // signed straight back out with "Tick the box". Someone whose account already accepted ticks it again, as on Log in.
  const needTick = !termsTime((await cookies()).get(TERMS_COOKIE)?.value);
  const reset = one("type") === "recovery";
  // Already signed in here (Dec 28): a sign-in link opened a second time, from the email or the browser's history, asked a signed-in
  // person to "Finish signing in" and tick the 18+ box again, and its button then landed on a page with nothing to say. Now the page
  // says who is signed in and the main button just goes on. The link can still be used (it may be for another account). Not for a
  // password reset: that link is the proof the reset page needs.
  const email = !reset && tokenHash ? (await getMe().catch(() => null))?.user?.email ?? "" : "";
  const next = safeNext(one("next") || null);
  return (
    <section className="mx-auto flex max-w-xl flex-col items-start gap-4 py-16 md:py-24">
      <h1 className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[40px]">{/* a reset link said "Finish signing in" over a button that sets a password (Dec 27) */}{reset ? "Reset your password" : email ? "You're signed in" : "Finish signing in"}</h1>
      {tokenHash && email && (
        <div data-testid="confirm-already" className="flex w-full flex-col items-start gap-4">
          <p className="text-[15px] leading-relaxed text-muted">You&apos;re already signed in as <span className="break-all font-medium text-text">{email}</span>.</p>
          <Link href={next} className={`${btnPrimary} min-h-12 w-full text-[15px]`} data-testid="confirm-continue">Continue</Link>
        </div>
      )}
      {tokenHash ? (
        <>
          <p className="text-[15px] leading-relaxed text-muted">{email
              ? "Is this link for a different account? You can still use it below."
              : <>{reset ? "Tap the button to set a new password." : "Tap the button to sign in to Kismet."} If you didn&apos;t ask for this link, close this page.</>}
          </p>
          <form method="post" action="/auth/callback" className="flex w-full flex-col items-start gap-4">
            <input type="hidden" name="token_hash" value={tokenHash} />
            <input type="hidden" name="type" value={one("type")} />
            <input type="hidden" name="next" value={next} />
            {needTick && (
              <div className="flex w-full flex-col gap-1">
                <label htmlFor="confirm-accept" className="flex cursor-pointer items-start gap-3 rounded-input border border-border bg-surface p-3 text-sm leading-snug text-soft has-[:focus-visible]:border-accent-border">
                  <input id="confirm-accept" name="accept" type="checkbox" required className="mt-0.5 size-5 flex-none accent-[var(--accent)]" />
                  <span>I&apos;m 18 or older and agree to the Terms and Privacy Policy.</span>
                </label>
                <p className="flex flex-wrap gap-x-5 text-sm">
                  <Link href="/terms" className="inline-flex min-h-11 min-w-11 items-center text-accent-hover underline underline-offset-4" target="_blank">Terms</Link>
                  <Link href="/privacy" className="inline-flex min-h-11 min-w-11 items-center text-accent-hover underline underline-offset-4" target="_blank">Privacy Policy</Link>
                </p>
              </div>
            )}
            {/* full width, as on Sign up and Log in: it was a small button at the left edge, on the one page whose only job is this tap (Dec 27) */}
            <SubmitOnce className={email ? "min-h-12 w-full rounded-input border border-border px-4 text-[15px] font-semibold text-soft hover:border-accent-border" : `${btnPrimary} min-h-12 w-full text-[15px]`} testId="confirm-sign-in">{reset ? "Set a new password" : email ? "Sign in with this link instead" : "Sign in"}</SubmitOnce>
          </form>
        </>
      ) : (
        <>
          <p className="text-[15px] leading-relaxed text-muted">This link isn&apos;t complete. Ask for a new one from the log in page.</p>
          {/* the way there: the page named it and offered no button (Dec 25) */}
          <Link href="/login" className={`${btnPrimary} min-h-12 w-full text-[15px]`} data-testid="confirm-to-login">Log in</Link>
        </>
      )}
    </section>
  );
}
