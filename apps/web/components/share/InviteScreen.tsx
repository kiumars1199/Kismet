"use client";
// UI v2 Invite (docs/design/ui-v2/Invite) and the Account invite card (docs/design/ui-v2/Account). Same live counter as the share
// sheet (useInvite: /api/invite, refreshed on focus and every 30 s). Signed out there is no invite link: say so and offer Log in and Sign up.
import { INVITE_TEXT } from "@/lib/share/inviteText";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Counter, InviteQr, useInvite, type InviteInfo } from "./InvitePanel";

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** /invite: the five steps, a centered QR, the link with Copy, and Share invite. */
export function InviteScreen() {
  const { info, error, off, retry } = useInvite();
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);

  if (off) {
    return (
      <div className="flex flex-col items-center gap-3 text-center" data-testid="invite-signed-out">
        {/* "Log in", the word on every other page (this one said "Sign in"), and a way in for someone with no account yet: the page
            offered them nothing (Dec 25). Both come back here. */}
        <p className="text-[15px] text-muted">Log in to get your own invite link and QR code.</p>
        <Link href="/login?next=/invite" className="flex min-h-[52px] w-full items-center justify-center rounded-button bg-accent px-5 text-base font-bold text-on-accent">Log in</Link>
        <p className="text-sm text-muted">New here? <Link href="/signup?next=/invite" data-testid="invite-sign-up" className="inline-flex min-h-11 items-center font-semibold text-accent-hover underline-offset-4 hover:underline">Sign up free</Link></p>
      </div>
    );
  }
  if (error && !info) {
    return (
      <div className="flex min-h-24 flex-col items-center gap-2" role="alert">
        <p className="text-sm text-soft">We couldn&apos;t load your invite link.</p>
        <button type="button" onClick={() => void retry()} className="min-h-11 rounded-button border border-border bg-surface-2 px-4 text-sm font-semibold">Try again</button>
      </div>
    );
  }
  if (!info) return <div aria-busy="true" className="h-[27rem] w-full" />;   // ~ the loaded height (CLS)

  const share = async () => {
    if (canShare) {
      try { await navigator.share({ title: "Kismet", text: INVITE_TEXT, url: info.url }); return; }
      catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    setCopied(await copy(info.url));
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="flex w-full flex-col items-center gap-[18px] text-center" data-testid="invite-panel">
      <div className="w-full text-left"><Counter info={info} /></div>
      <InviteQr url={info.url} size="size-[200px] rounded-[20px]" />
      <span className="text-sm text-muted">Friends scan this, or use your link:</span>
      <div className="flex min-h-[52px] w-full items-center justify-between gap-2 rounded-button border border-border bg-surface pl-4 pr-2">
        <input readOnly value={info.url} aria-label="Your invite link" onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 bg-transparent text-[15px] text-text outline-none" />
        <button type="button" onClick={async () => { setCopied(await copy(info.url)); setTimeout(() => setCopied(false), 2000); }}
          className="min-h-11 rounded-[10px] bg-surface-2 px-3.5 text-sm font-bold text-accent">{copied ? "Copied" : "Copy"}</button>
      </div>
      <button type="button" onClick={() => void share()} className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-button bg-accent px-5 text-base font-bold text-on-accent">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6h14v-6" /></svg>
        Share invite
      </button>
      <p className="text-[13px] text-faint">When 5 friends sign up from your link and confirm their email, you get a month of Premium free. Sign-ups from your own devices don&apos;t count.</p>
    </div>
  );
}

/** /account: the invite row, with the live n of 5. Hidden while there's no link (signed out, accounts off). */
export function InviteCard() {
  const { info, off } = useInvite();
  if (off) return null;
  return (
    <Link href="/invite" data-testid="account-invite" className="flex items-center gap-3.5 rounded-card border border-border bg-surface p-4 hover:border-accent-border">
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="font-bold">Invite 5 friends, get Premium free for a month</span>
        {info ? <CardCounter info={info} /> : <span aria-busy="true" className="h-[26px]" />}
      </span>
      <span aria-hidden="true" className="text-xl text-faint">›</span>
    </Link>
  );
}

function CardCounter({ info }: { info: InviteInfo }) {
  const n = Math.min(info.verified, info.target);
  return (
    <>
      <span className="flex gap-1" role="progressbar" aria-valuemin={0} aria-valuemax={info.target} aria-valuenow={n} aria-label="Friends joined">
        {Array.from({ length: info.target }, (_, i) => <span key={i} aria-hidden="true" className={`h-1.5 flex-1 rounded-md ${i < n ? "bg-accent" : "bg-track"}`} />)}
      </span>
      <span data-testid="invite-counter" className="text-[13px] text-muted">{n} of {info.target} joined</span>
      {info.rewarded && <span data-testid="invite-rewarded" className="text-[13px] text-accent">Your free month of Premium is on your account.</span>}
    </>
  );
}
