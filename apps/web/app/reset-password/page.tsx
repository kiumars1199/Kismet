// Set a new password (T-275). Reached from a password-reset email via /auth/callback, which signs the browser in and
// sets the 15-minute reset marker (lib/auth/password.ts). Without both, explain and point back to "Forgot password?".
import Link from "next/link";
import { btnPrimary } from "@/components/kit/classes";   // the class names only: this page is rendered on the server
import { ResetAgain } from "@/components/auth/ResetAgain";
import { ResetForm } from "@/components/auth/ResetForm";
import { getUser } from "@/lib/auth/server";
import { hasResetDone, hasResetProof } from "@/lib/auth/password";

export const metadata = { title: "Set a new password", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await getUser();
  const ok = !!user && (await hasResetProof(user.id));
  // Saved a moment ago in this browser, and the page was loaded again (Jan 1): it says so, instead of "the link may have expired".
  const changed = !ok && !!user && (await hasResetDone(user.id));
  return (
    <section className="mx-auto flex w-full max-w-[420px] flex-col gap-7 py-6 md:py-14">
      <header className="flex flex-col gap-2.5">
        <h1 className="text-balance text-[32px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[40px]">Set a new password</h1>
        {ok && <p className="text-[15px] leading-relaxed text-muted">For <span className="break-words [overflow-wrap:anywhere]">{user.email}</span>. At least 8 characters.</p>}{/* a long address wraps (Jan 2) */}
      </header>
      {ok ? (
        <ResetForm email={user.email} />
      ) : changed ? (
        <div data-testid="reset-changed" className="flex flex-col gap-3 rounded-card border border-accent-border bg-accent-bg p-5">
          <h2 className="text-lg font-semibold text-accent-soft">Password changed</h2>
          <p className="text-sm leading-relaxed text-accent-softer">You&apos;re signed in. Next time, log in with the new password.</p>
          <Link href="/" className={`${btnPrimary} w-fit`}>Go to Today</Link>
          {/* An older reset email opened now, or the new password mistyped: the way to another link stays (review, Jan 1). Log in would
              only send a signed-in person back to Today. */}
          <p data-testid="reset-changed-again" className="mt-2 border-t border-accent-border pt-4 text-sm leading-relaxed text-accent-softer">Need to change it again? We can email a new reset link to <span className="break-all font-semibold">{user!.email}</span>.</p>
          {user!.email && <ResetAgain email={user!.email} quiet />}
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5 text-sm leading-relaxed text-soft">
          <p>
            This page works only right after you open a password-reset link from your email, in this browser, within
            15 minutes. The link may have expired or been opened somewhere else.
          </p>
          {/* Dec 24: the link read "Send a new reset link" but only opened the login page, where nothing is sent until the email is typed
              and "Forgot password?" is tapped. It now says what to do, and is a button a thumb can hit (it was a 20 px tall text link). */}
          {user?.email ? (
            /* signed in (a used reset link reopened, or a sign-in link followed from the failed one): the log-in page would only send
               them back to Today, so the new link is asked for right here (Dec 27) */
            <>
              <p data-testid="reset-again">You&apos;re signed in as <span className="break-all font-semibold text-text">{user.email}</span>. We can email you a new reset link.</p>
              <ResetAgain email={user.email} />
            </>
          ) : (
            <>
              <p data-testid="reset-again">To get a new link: on the login page, type your email and tap “Forgot password?”.</p>
              <Link href="/login" className={`${btnPrimary} w-fit`}>Go to log in</Link>
            </>
          )}
        </div>
      )}
    </section>
  );
}
