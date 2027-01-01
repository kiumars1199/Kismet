"use client";
// /reset-password form: POST /api/auth/password/update (needs the session and reset marker the email link set).
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { btnPrimary, input } from "@/components/kit";
import { fetchEnds } from "@/lib/fetchEnds";
import { takeResetNext } from "@/lib/auth/reset-next";

export function ResetForm({ email }: { email?: string | null } = {}) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  // Where they were headed when they tapped "Forgot password?" in this browser (lib/auth/reset-next.ts): offered first, with Today beside it.
  const [next, setNext] = useState<string | null>(null);
  const id = useId();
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

  async function save(e: FormEvent) {
    e.preventDefault();
    setState("busy");
    setError("");
    const res = await fetchEnds("/api/auth/password/update", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }),
    }).catch(() => null);
    if (res?.ok) { setNext(takeResetNext()); return setState("done"); }
    setState("idle");
    setError(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't save it. Check your connection and try again.");
  }

  // "Password changed" takes the focus the button had (Jan 1; the same as "Check your email", Dec 28): the form and the pressed button
  // are gone when it appears, and a card that arrives already filled in is not reliably read out by a screen reader.
  const doneHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (state === "done") doneHeading.current?.focus({ preventScroll: true }); }, [state]);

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
    <form method="post" onSubmit={save} className="flex flex-col gap-3">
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
          className="absolute inset-y-0 right-0 min-w-16 px-3 text-xs font-medium text-accent-hover">
          {show ? "Hide" : "Show"}
        </button>
      </div>
      <button type={ready ? "submit" : "button"} className={`${btnPrimary} min-h-12 text-[15px]`} disabled={state === "busy"}>
        {state === "busy" ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}
