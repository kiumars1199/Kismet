"use client";
// Contact: "Email us" opens the phone's mail app. On a phone with none set up (Gmail in a browser, a work phone) the tap did nothing,
// and the address under it is the same kind of link (independent read, Jan 1). This copies the address, and says so.
import { useEffect, useState } from "react";

export const COPIED = "Copied. Paste it into your email app.";
export const NOT_COPIED = "Couldn't copy. Press and hold the address above to copy it.";

export function CopyAddress({ email }: { email: string }) {
  const [said, setSaid] = useState<"" | "yes" | "no">("");
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(""), 6_000);
    return () => clearTimeout(t);
  }, [said]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(email); setSaid("yes"); } catch { setSaid("no"); }
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <button type="button" data-testid="contact-copy" onClick={() => void copy()} className="inline-flex min-h-11 items-center rounded-input border border-border bg-muted-bg px-4 text-sm font-semibold text-text hover:border-accent-border">
        Copy address
      </button>
      <p role="status" data-testid="contact-copied" className={`min-h-5 text-center text-sm ${said === "no" ? "text-warning" : "text-soft"}`}>{said === "yes" ? COPIED : said === "no" ? NOT_COPIED : ""}</p>
    </div>
  );
}
