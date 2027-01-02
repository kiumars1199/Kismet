"use client";
// /reset-password form: POST /api/auth/password/update (needs the session and reset marker the email link set).
import { failureWords } from "@/lib/auth/our-side";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { btnPrimary, input } from "@/components/kit";
import { fetchEnds } from "@/lib/fetchEnds";
import { takeResetNext } from "@/lib/auth/reset-next";

/** True from the moment the new password is saved, for as long as this page's scripts live. Back to this page (from Today, reached by a
 *  tap inside the app) brings the form as it first arrived, empty and live, though the link behind it is spent: it read as if the
 *  change had not happened, and saving again answered "Open the reset link from your email again." (Jan 2). A form that finds this
 *  asks the server for the page as it is now ("Password changed"). Kept in memory, not in the tab's storage (review, Jan 2): a new
 *  reset link opens the page afresh, scripts and all, so its form never finds an old mark and is never taken away mid-typing. */
let savedHere = false;
const saved = { mark() { savedHere = true; }, take() { const was = savedHere; savedHere = false; return was; } };
/** For tests: as if the page's scripts had just arrived. */
export const forgetResetSaved = () => { savedHere = false; };

export function ResetForm({ email }: { email?: string | null } = {}) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  // Where they were headed when they tapped "Forgot password?" in this browser (lib/auth/reset-next.ts): offered first, with Today beside it.
  const [next, setNext] = useState<string | null>(null);
  const id = useId();
  // A form that came back with Back after the save (see savedHere). While the server is asked, it already says what happened;
  // a new reset link opened later in this tab gets its form once the answer is in.
  const router = useRouter();
  const [asking, ask] = useTransition();
  const [returned, setReturned] = useState(false);
  const arrived = useRef(false);   // once, as the form arrives: a later render must not spend the mark this same form has just set
  useEffect(() => { if (arrived.current) return; arrived.current = true; if (saved.take()) { setReturned(true); ask(() => router.refresh()); } }, [router]);
  // Typed before this page's scripts were ready (the email link opens the page afresh; on a slow phone the box is there a second or more
  // earlier). The box held the password and this form did not: it was emptied at the next tap (Dec 25). Read once, when the scripts arrive.
  useEffect(() => {
    const early = (document.getElementById(id) as HTMLInputElement | null)?.value;
    if (early) setPassword((v) => v || early);
    setReady(true);
  }, [id]);
  // Tapped before the scripts were ready, the button made the browser send the form itself: the page loaded again with the box empty.
  // Until then it is a plain button, so an early tap does nothing and the password stays.
  const [ready, setReady] = useState(false);
  // That early tap was then lost for good (Jan 2, slow phone): the tap is kept and made again when the scripts arrive (EarlyTaps), but it
  // landed in the instant the button was still the plain one, so nothing was sent and nothing said so: "Save new password" looked
  // untouched. A tap that finds the plain button is remembered, and the form is sent, once, as soon as the button is the real one.
  const form = useRef<HTMLFormElement>(null);
  const wanted = useRef(false);
  useEffect(() => {
    if (!ready || !wanted.current) return;
    wanted.current = false;
    form.current?.requestSubmit?.();   // the same checks and the same handler as a tap (an iPhone from before 2022 has no such call: nothing happens, as before)
  }, [ready]);

  // Two taps in the same instant both got here before the button could be switched off: two saves were sent, and the second, refused
  // because the link was spent by the first, could answer last and put an error over "Password changed" (Jan 2).
  const sending = useRef(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    try { await send(); } finally { sending.current = false; }
  }
  async function send() {
    setState("busy");
    setError("");
    const res = await fetchEnds("/api/auth/password/update", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }),
    }).catch(() => null);
    if (res?.ok) { saved.mark(); setNext(takeResetNext()); return setState("done"); }
    setState("idle");
    setError(await failureWords(res, "Couldn't save it. Check your connection and try again."));   // a fault on our server is not blamed on their connection
  }

  // "Password changed" takes the focus the button had (Jan 1; the same as "Check your email", Dec 28): the form and the pressed button
  // are gone when it appears, and a card that arrives already filled in is not reliably read out by a screen reader.
  const doneHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (state === "done") doneHeading.current?.focus({ preventScroll: true }); }, [state]);

  if (returned && asking) {
    return (
      <div role="status" data-testid="reset-returned" className="flex flex-col gap-3 rounded-card border border-accent-border bg-accent-bg p-5">
        <h2 className="text-lg font-semibold text-accent-soft">Password changed</h2>
        <p className="text-sm leading-relaxed text-accent-softer">You&apos;re signed in. Next time, log in with the new password.</p>
        <Link href="/" className={`${btnPrimary} w-fit`}>Go to Today</Link>
      </div>
    );
  }
  if (state === "done") {
    return (
      <div role="status" className="flex flex-col gap-3 rounded-card border border-accent-border bg-accent-bg p-5">
        <h2 ref={doneHeading} tabIndex={-1} className="text-lg font-semibold text-accent-soft outline-none">Password changed</h2>
        <p className="text-sm leading-relaxed text-accent-softer">You&apos;re signed in. Next time, log in with the new password.</p>
        {/* the only way on from here: a button a thumb can hit (it was a 20 px tall text link, Dec 24) */}
        {next ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href={next} data-testid="reset-continue" className={`${btnPrimary} w-fit`}>Continue where you left off</Link>
            <Link href="/" className="inline-flex min-h-11 items-center text-sm font-medium text-accent-soft underline underline-offset-4">Go to Today</Link>
          </div>
        ) : <Link href="/" className={`${btnPrimary} w-fit`}>Go to Today</Link>}
      </div>
    );
  }
  return (
    <form ref={form} method="post" onSubmit={save} className="flex flex-col gap-3">
      {/* The keyboard's "Go" sends a one-box form by itself. Before this page's scripts arrive that was the browser's own send: the page
          loaded again and the password just typed was gone (Jan 1). A form whose first send button is switched off is not sent that
          way; the real button below takes over once the scripts are here. */}
      {!ready && <button type="submit" disabled hidden />}
      {error && <p role="alert" className="rounded-input border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-text">{error}</p>}
      {/* Whose password this is, for the phone's password manager (Jan 1). The form had the new password and no account: offered to
          save it, the manager kept it with no name, or under the last address typed on this site, and the next Log in was filled with
          the old password. Not shown and not editable: the page's first line already says "For <email>". */}
      {email && <input type="email" name="username" autoComplete="username" value={email} readOnly hidden tabIndex={-1} aria-hidden="true" />}
      <label htmlFor={id} className="text-xs font-medium text-muted">New password</label>
      <div className="relative">
        <input
          id={id} type={show ? "text" : "password"} required minLength={8} maxLength={72} autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          value={password} onChange={(e) => setPassword(e.target.value)} className={`${input} w-full pr-20`}
        />
        <button type="button" aria-pressed={show} aria-label="Show password" onClick={() => setShow((v) => !v)}
          onMouseDown={(e) => e.preventDefault()}   // a tap leaves the focus in the password box (Jan 2): typing goes on, a phone's keyboard stays up
          className="absolute inset-y-0 right-0 min-w-16 px-3 text-xs font-medium text-accent-hover">
          {show ? "Hide" : "Show"}
        </button>
      </div>
      <button type={ready ? "submit" : "button"} data-enter={ready ? undefined : ""} /* Enter in the box before the code presses this button (lib/earlyTaps.ts), so it is kept like a tap (Jan 2) */ onClick={() => { if (!ready) wanted.current = true; }} className={`${btnPrimary} min-h-12 text-[15px]`} disabled={state === "busy"}>
        {state === "busy" ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}
