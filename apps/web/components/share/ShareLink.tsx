"use client";
// One tap to send a bet to a friend: the phone's own share sheet, or a copied link where there is none (Dec 24: a Kalshi bet's page had neither).
import { useState } from "react";
import { copyText } from "@/lib/copyText";

/** `bet`: the bet's own name, sent with the link. A Kalshi link opens the sign-up for a friend without an account, so its preview can only say
 *  "Kalshi bet · Kismet": the message didn't tell which bet it was (Dec 30). */
export function ShareLink({ path, bet, className }: { path: string; bet: string; className?: string }) {
  const [said, setSaid] = useState("");
  const share = async () => {
    const url = `${location.origin}${path}`;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) return void navigator.share({ title: bet, text: bet, url }).catch(() => { /* closed without sending */ });
    setSaid((await copyText(url)) ? "Link copied" : "Couldn't copy the link");
    setTimeout(() => setSaid(""), 2500);
  };
  return (
    <>
      <button type="button" data-testid="share-link" onClick={() => void share()} className={className}>{said || "Share"}</button>
      {/* beside the button, not in it: words inside a status don't name a button, and a screen reader said only "button" */}
      <span role="status" className="sr-only">{said}</span>
    </>
  );
}
