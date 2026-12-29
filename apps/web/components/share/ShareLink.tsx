"use client";
// One tap to send a bet to a friend: the phone's own share sheet, or a copied link where there is none (Dec 24: a Kalshi bet's page had neither).
import { useState } from "react";
import { copyText } from "@/lib/copyText";

export function ShareLink({ path, className }: { path: string; className?: string }) {
  const [said, setSaid] = useState("");
  const share = async () => {
    const url = `${location.origin}${path}`;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) return void navigator.share({ url }).catch(() => { /* closed without sending */ });
    setSaid((await copyText(url)) ? "Link copied" : "Couldn't copy the link");
    setTimeout(() => setSaid(""), 2500);
  };
  return (
    <button type="button" data-testid="share-link" onClick={() => void share()} className={className}>
      <span role="status">{said || "Share"}</span>
    </button>
  );
}
