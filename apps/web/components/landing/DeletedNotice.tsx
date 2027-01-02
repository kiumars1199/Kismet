"use client";
// Deleting an account ends on the homepage at /?deleted=1 (components/auth/AccountActions.tsx), and the homepage said nothing: the
// ordinary front page, as if the button had only signed them out (Dec 27). One line says it worked. Read from the address in the
// browser, so the page the server makes stays the same for everyone.
import { useEffect, useState } from "react";

export const DELETED_TEXT = "Your account is deleted, with everything saved in it. Any subscription was canceled.";

export function DeletedNotice() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deleted") === "1") setOn(true);
  }, []);
  // the status region is always there, so the line is read out when it appears; it takes no room until then
  return (
    <div role="status" data-testid="deleted-notice" className={on ? "rounded-card border border-border bg-surface px-4 py-3 text-sm text-soft" : "hidden"}>
      {on ? DELETED_TEXT : ""}
    </div>
  );
}
