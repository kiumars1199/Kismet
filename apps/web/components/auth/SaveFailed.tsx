"use client";
// Dec 22: editing or deleting a logged bet, an alert switch, a note or a target price failed without a word when the connection dropped (Delete even
// closed as if it had worked). A save no button reports itself ends here: one short line, the same everywhere.
import { useEffect, useRef, useState } from "react";
import { SaveError } from "@/lib/repo";
import { QuotaExceeded, unsaved } from "@/lib/repo/supabase";

export function SaveFailed() {
  const [msg, setMsg] = useState<{ text: string; n: number } | null>(null);
  const n = useRef(0);
  useEffect(() => {
    const on = (e: PromiseRejectionEvent) => {
      if (!(e.reason instanceof SaveError || unsaved.has(e.reason))) return;
      e.preventDefault();   // said here: not an app crash
      setMsg({ n: ++n.current, text: e.reason instanceof QuotaExceeded ? e.reason.message : "Couldn't save that. Check your connection and try again." });
    };
    window.addEventListener("unhandledrejection", on);
    return () => window.removeEventListener("unhandledrejection", on);
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 6_000);
    return () => clearTimeout(t);
  }, [msg]);
  if (!msg) return null;
  return (
    // a popover: the top layer, so an open edit window (showModal) doesn't cover it; the ref shows it again for each new failure (key)
    <p key={msg.n} ref={(el) => { el?.showPopover?.(); }} popover="manual" role="alert" data-testid="save-failed" className="fixed inset-x-4 bottom-auto my-0 top-[calc(env(safe-area-inset-top)+4.5rem)] z-[100] mx-auto w-fit max-w-md rounded-xl border border-warning/40 bg-raised px-4 py-3 text-sm text-warning shadow">
      {msg.text}
    </p>
  );
}
