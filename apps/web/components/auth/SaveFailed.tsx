"use client";
// Dec 22: editing or deleting a logged bet, an alert switch, a note or a target price failed without a word when the connection dropped (Delete even
// closed as if it had worked). A save no button reports itself ends here: one short line, the same everywhere.
import { useEffect, useRef, useState } from "react";
import { SaveError } from "@/lib/repo";
import { QuotaExceeded, SIGNED_OUT_EVENT, SignedOut, unsaved } from "@/lib/repo/supabase";

export function SaveFailed() {
  const [msg, setMsg] = useState<{ text: string; n: number; login?: string } | null>(null);
  const n = useRef(0);
  useEffect(() => {
    const on = (e: PromiseRejectionEvent) => {
      if (!(e.reason instanceof SaveError || unsaved.has(e.reason))) return;
      e.preventDefault();   // said here: not an app crash
      if (e.reason instanceof SignedOut) return;   // the event below already said it
      setMsg({ n: ++n.current, text: e.reason instanceof QuotaExceeded ? e.reason.message : "Couldn't save that. Check your connection and try again." });
    };
    const out = () => setMsg({
      n: ++n.current, text: "You're signed out, so that wasn't saved.",
      login: `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
    });
    window.addEventListener("unhandledrejection", on);
    window.addEventListener(SIGNED_OUT_EVENT, out);
    return () => { window.removeEventListener("unhandledrejection", on); window.removeEventListener(SIGNED_OUT_EVENT, out); };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.login ? 15_000 : 6_000);   // time to reach Log in
    return () => clearTimeout(t);
  }, [msg]);
  if (!msg) return null;
  return (
    // a popover: the top layer, so an open edit window (showModal) doesn't cover it; the ref shows it again for each new failure (key)
    <p key={msg.n} ref={(el) => { el?.showPopover?.(); }} popover="manual" role="alert" data-testid="save-failed" className="fixed inset-x-4 bottom-auto my-0 top-[calc(env(safe-area-inset-top)+4.5rem)] z-[100] mx-auto w-fit max-w-md rounded-xl border border-warning/40 bg-raised px-4 py-3 text-sm text-warning shadow">
      {msg.text}
      {msg.login && <a href={msg.login} className="ml-2 inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4">Log in</a>}
    </p>
  );
}
