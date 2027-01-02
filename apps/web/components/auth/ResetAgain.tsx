"use client";
// /reset-password without a fresh reset link, for someone who IS signed in (Dec 27). The page said "Go to log in", and the log-in page
// sends a signed-in person straight back to Today: there was no way from here to a new password. This asks for the link in one tap,
// for the account's own address (POST /api/auth/reset, the same request "Forgot password?" makes).
import { useState } from "react";
import { btnPrimary } from "@/components/kit";
import { fetchEnds } from "@/lib/fetchEnds";
import { failureWords } from "@/lib/auth/our-side";

export const RESET_AGAIN_SENT = "We sent a reset link to";
export const RESET_AGAIN_FAILED = "Couldn't send the reset link. Check your connection and try again.";

export function ResetAgain({ email, quiet = false }: { email: string;
  /** beside a message that is good news ("Password changed"): the button is an extra, not the way on */ quiet?: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState("");
  async function send() {
    if (state === "busy") return;
    setState("busy"); setError("");
    const res = await fetchEnds("/api/auth/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => null);
    if (res?.ok) return setState("sent");
    setState("idle");
    setError(await failureWords(res, RESET_AGAIN_FAILED));   // a fault on our server is not blamed on their connection
  }
  if (state === "sent") {
    return <p role="status" data-testid="reset-again-sent" className="text-soft">{RESET_AGAIN_SENT} <span className="break-all font-semibold text-text">{email}</span>. Open it within 15 minutes.</p>;
  }
  return (
    <>
      <button type="button" data-testid="reset-again-send" onClick={send} aria-busy={state === "busy"} className={`${quiet ? "inline-flex min-h-11 items-center text-left text-sm font-medium text-accent-soft underline underline-offset-4" : btnPrimary} w-fit ${state === "busy" ? "opacity-70" : ""}`}>
        {state === "busy" ? "Sending…" : "Email me a new reset link"}
      </button>
      <p role="alert" className="min-h-5 text-[13px] text-negative">{error}</p>
    </>
  );
}
