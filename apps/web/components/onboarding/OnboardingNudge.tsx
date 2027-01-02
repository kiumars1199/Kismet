"use client";
// One-time "Choose your topics" prompt for people who haven't onboarded. Mount at the top of / (Best bets).
import { stakeAtDone } from "@/lib/onboarding/stake";
import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getRepo } from "@/lib/repo";
import { useProfile, useRepoReady } from "@/lib/repo/hooks";
import { currentMe, useMe } from "@/lib/me";
import { Tour } from "./Tour";   // the first-run spotlight tour lives here too: it only shows once started

export const NUDGE_KEY = "me:v1:nudge_dismissed";
const KEY = NUDGE_KEY;
/** What this browser remembers: setup is done or the line was dismissed, and whether the account has it too. Dec 26: a save lost to a bad signal was
 *  never tried again, so the server drew the line on every visit, this browser took it away, and Today jumped up 62 px each time. */
export const rememberDone = (saved: boolean) => { try { const who = currentMe()?.user?.id; localStorage.setItem(KEY, `${saved ? "1" : "save"}${who ? `:${who}` : ""}`); } catch { /* storage off */ } };
/** Whose it is. The note was the browser's, not the account's (Jan 2): a second account on the same phone never saw "Choose your
 *  topics", and if the first account's save had failed, the second one's first visit to Today wrote "setup done" and a $10 usual bet
 *  into ITS profile. The note now carries the account it was made for; another account's note says nothing about this one. A note
 *  with no name on it (made before this, or with accounts off) counts for whoever is here, as it did. */
export function readDone(uid: string | null | undefined): { hidden: boolean; pending: boolean } {
  try {
    const v = localStorage.getItem(KEY);
    if (!v) return { hidden: false, pending: false };
    const [what, who] = v.split(":");
    // until the account is known, a named note still hides the line (it is nearly always this account's, and the page must not jump),
    // but nothing is saved on its word
    return { hidden: !who || !uid || who === uid, pending: what === "save" && (!who || who === uid) };
  } catch { return { hidden: false, pending: false }; }
}

export function OnboardingNudge({ initial = null }: { initial?: boolean | null }) {
  const { onboarded_at, favorite_topics } = useProfile();
  // #22 (Nov 20): only once the account's profile has loaded. Shown on the server render (as before), it flashed for
  // everyone who had already finished or dismissed setup, on every visit, since /bets is behind the account wall.
  const ready = useRepoReady();
  const [hidden, setHidden] = useState(false);
  // Nov 21: the nudge can now be tapped before the profile has loaded (it is in the first HTML); the save waits for
  // the account's repo, or it would go nowhere and the banner would come back on the next device.
  const [pending, setPending] = useState(false);
  const uid = useMe()?.user?.id;
  useEffect(() => {
    const was = readDone(uid);
    setHidden(was.hidden);
    setPending(was.pending);
  }, [uid]);
  // P9: someone who already chose topics (here or in Settings) has nothing to choose
  // Nov 21: until the profile loads, the server's answer (from the account's profile) decides, so the nudge is in the
  // first HTML and doesn't push the cards down a second later. null: unknown, wait for the profile as before.
  const show = !hidden && (ready ? !onboarded_at && !favorite_topics.length : initial === true);
  // #22: dismissing counts as skipping setup (as /onboarding's "Skip setup" does): saved to the account, so the banner
  // stays gone on every device, not only in this browser
  useEffect(() => {
    if (!pending || !ready) return;
    setPending(false);
    // with the $10 usual bet a finished setup saves, when none was ever chosen (lib/onboarding/stake): dismissing this skipped that too
    getRepo().profile.patch({ onboarded_at: new Date().toISOString(), ...stakeAtDone(getRepo().profileSnapshot(), false) }).then(() => rememberDone(true), (e) => console.error("[nudge] could not save:", e));
  }, [pending, ready]);
  const dismiss = () => {
    setHidden(true);
    rememberDone(false);
    setPending(true);
  };

  return (
    // Short enough for a 320 px phone: "to see them first" was cut off there (Dec 30)
    // docs/17 fix 7: one slim line, lighter than the content; dismissal is remembered
    // Tour keeps one place in the tree, so the nudge leaving at hydration doesn't restart it
    <><Tour />{show && <aside aria-label="Get started" className="flex min-h-11 items-center gap-3 rounded-input border border-border bg-surface pl-4 text-[13px] text-soft">
      <p className="min-w-0 flex-1 leading-snug">
        <Link href="/onboarding" className="inline-flex min-h-11 items-center font-semibold text-accent-hover hover:text-accent-soft">Choose your topics<LinkPending late /></Link>
        <span className="text-muted"> to see first.</span>
      </p>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="flex size-11 flex-none items-center justify-center rounded-input text-muted hover:text-text">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </aside>}</>
  );
}
