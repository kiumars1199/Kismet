"use client";
// Onboarding (docs/05 F-19): 3 skippable steps. Topics → favorites; how you bet → default stake; a short tour.
// Ends on the safe `next` page when sign-in brought one, else Best bets filtered to the chosen topics.
// Finishing or skipping sets profile.onboarded_at; a failed or slow save shows an error and still navigates.
import { neverChosen, rememberStakePicked, stakeAtDone, stakeWasPicked } from "@/lib/onboarding/stake";
import { fetchTwice } from "@/lib/ask";
import { useMe } from "@/lib/me";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TopicsPicker } from "@/components/settings/TopicsPicker";
import { pendingTopics, settleTopicSaves } from "@/lib/topics/active";
import { toQuery } from "@/lib/filters/url";
import { FilterState } from "@/lib/filters/state";
import { money } from "@/lib/format";
import { otherStakeText, otherStakeUsd } from "@/lib/onboarding/other-stake";
import { DEMO_MODE, getRepo, isRepoReady, repoReady } from "@/lib/repo";
import { useProfile, useRepoReady } from "@/lib/repo/hooks";
import { DEFAULT_PROFILE } from "@/lib/repo/types";
import { navigationKind } from "@/lib/auth/email-wait";
import { SignedOut } from "@/lib/repo/supabase";
import { PAYOUT_PREFS } from "@/lib/payout-pref";
import { TOUR_KEY } from "./Tour";
import { rememberDone } from "./OnboardingNudge";

const STAKES = [10, 25, 50, 100, 250];
const STEPS = [
  { title: "What do you bet on?", line: "Your list opens on these." },
  { title: "How do you bet?", line: "Two quick answers. You can change both anytime in Settings." },
  { title: "How Kismet works", line: "Three things, then your bets." },
];

/** Marc, Dec 23: "they need to understand what we do". What Kismet is, how to read a card, that bets lose; nothing about features. */
const explain = (venue: string) => [
  { title: "We check the bets, you place them", body: `${venue} is ${venue === "Kalshi" ? "a US site" : "a site"} where you bet on sports and events. Kismet checks its open bets and lists the most likely winners first. Like one? You place it yourself on ${venue}.` },
  { title: "How to read a bet", body: "“80% chance” is how likely the bet is to win. “Pays 1.20x” means $10 comes back as $12 if it wins. Likelier bets pay less." },
  { title: "Any bet can lose", body: "Even an 80% bet loses about 1 time in 5. Tap “Why this bet?” to see where the chance comes from." },
];

const within = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timed out")), ms))]);

/** The last button while setup saves and Today loads (1 to 2 s on a slow phone, and the button only dimmed: Dec 24). */
export const OPENING = "Opening your list…";
/** How long Next takes no tap after a step opens: longer than a double tap, shorter than reading anything. */
export const SETTLE_MS = 350;
/** Finishing or skipping with no connection: nothing can be saved or opened, so setup stays on screen. */
/** A payout or stake choice on step 2 that did not reach the account. */
/** "try again", not "tap it again": an amount typed in Other has nothing to tap. */
export const CHOICE_NOT_SAVED = "Couldn't save that. Check your connection, then try again.";
export const OFFLINE_TEXT = "You're offline. Check your connection, then tap again.";
/** The step the address names: #step-2 → 1, #step-3 → 2, anything else the first. */
export function stepInUrl(): number {
  const m = /^#step-([23])$/.exec(typeof location === "undefined" ? "" : location.hash);
  return m ? Number(m[1]) - 1 : 0;
}
/** How many of setup's own history entries lie under this one (0 on the first step, or on a step opened by a link).
 *  Kept in the entry itself, and in this tab's storage by step (Dec 28): the router rewrites an entry's state now and then and drops what
 *  setup put there. Step 3 then counted one entry instead of two, finishing folded away only one, and Back from the list reopened setup. */
const DEPTH_KEY = "kismet:ob-depth";
const keptDepths = (): Record<string, number> => { try { const v: unknown = JSON.parse(sessionStorage.getItem(DEPTH_KEY) ?? "{}"); return v && typeof v === "object" ? (v as Record<string, number>) : {}; } catch { return {}; } };
const keepDepth = (step: number, depth: number) => { try { sessionStorage.setItem(DEPTH_KEY, JSON.stringify({ ...keptDepths(), [step]: depth })); } catch { /* storage off: the entry's own state is all there is */ } };
const forgetDepths = () => { try { sessionStorage.removeItem(DEPTH_KEY); } catch { /* as above */ } };
let setupSeen = false;
const firstSetupSincePageLoad = (): boolean => { const first = !setupSeen; setupSeen = true; return first; };
const depthHere = (): number => {
  try {
    const d = (history.state as { obDepth?: unknown } | null)?.obDepth;
    if (typeof d === "number" && d > 0) return d;
    const kept = keptDepths()[stepInUrl()];
    return stepInUrl() > 0 && typeof kept === "number" && kept > 0 && kept <= 2 ? kept : 0;
  } catch { return 0; }
};

/** What the "x" on the payout choices means, in one line, for someone who has never seen a payout written that way. */
export const PAYOUT_X_MEANS = "“2x” means $10 comes back as $20 if it wins.";

/** `next`: a same-origin path already checked by the page (safeNext); "/" counts as none. */
export function Onboarding({ next, venue = "Kalshi" }: { next?: string; venue?: "Kalshi" | "Polymarket" }) {
  const router = useRouter();
  const profile = useProfile();
  const account = useMe()?.user?.email ?? "";
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  // Skip is disabled until hydrated (a click on the server HTML did nothing) and while finishing (one save, one navigation).
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  // Only once the account's own profile is here: until then useProfile() is this browser's copy, where a member of months reads as new,
  // and the line said "New account" and then changed its mind (review, Jan 2).
  const loaded = useRepoReady();
  const wasDone = useRef(false);
  if (!busy) wasDone.current = !!profile.onboarded_at;
  const again = wasDone.current;
  const started = useRef(false);
  const leaving = useRef(false);
  // The step the page was opened (or reloaded) on. Showing it is not a step change: a reload on step 2 or 3 jumped to the top and
  // moved focus to the heading, throwing away the place the browser had restored (Dec 28, code review).
  const arrivedOn = useRef<number | null>(null);
  // The phone's own Back (Dec 24): each step is a history entry (#step-2, #step-3), so Back goes to the step before instead of out of setup
  // with it half done, and a refresh stays on the step. finish() folds those entries away, so Back from Today never reopens setup.
  useEffect(() => {
    setReady(true);
    // A page load that is not a reload or Back/Forward has none of setup's entries under it, whatever an earlier, abandoned run left in
    // this tab's storage (Dec 28, code review): a step opened afresh by its address trusted that count, and Back or finishing stepped
    // out of setup, to whatever page came before. Only for the first setup since the page loaded: one come back to inside the site keeps it.
    if (firstSetupSincePageLoad() && navigationKind() === "navigate") forgetDepths();
    arrivedOn.current = stepInUrl();
    setStep(stepInUrl());
    const onPop = () => { if (!leaving.current) setStep(stepInUrl()); };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  function goTo(n: number) {
    if (n > step) {
      try { const d = depthHere() + 1; history.pushState({ obDepth: d }, "", `${location.pathname}${location.search}#step-${n + 1}`); keepDepth(n, d); } catch { /* history off: the step still changes */ }
      setStep(n);
    } else if (depthHere() > 0) history.back();   // our own entry: popstate sets the step
    else {   // arrived on this step by a refresh or a link: nothing of ours underneath
      try { history.replaceState(history.state, "", `${location.pathname}${location.search}${n > 0 ? `#step-${n + 1}` : ""}`); } catch { /* as above */ }
      setStep(n);
    }
  }
  // How tall the tab bar at the bottom of the screen is right now (0 when it is not shown): the Back / Next bar stands on it.
  const [tabsH, setTabsH] = useState<number | null>(null);
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>('nav[aria-label="Main"].fixed');
    const read = () => setTabsH(nav && getComputedStyle(nav).display !== "none" ? Math.round(nav.getBoundingClientRect().height) : 0);
    read();
    addEventListener("resize", read);
    const ro = nav && typeof ResizeObserver !== "undefined" ? new ResizeObserver(read) : null;
    if (nav) ro?.observe(nav);
    return () => { removeEventListener("resize", read); ro?.disconnect(); };
  }, []);
  // A new step opens at its top (Dec 28). The page kept its scroll, so after a long list of topics step 2 opened part-way down,
  // or on the footer, with its heading and its buttons off screen.
  const shownStep = useRef<number | null>(null);
  useEffect(() => {
    if (arrivedOn.current === step) arrivedOn.current = null;   // the step in the address when the page opened: shown as it is
    else if (shownStep.current !== null && shownStep.current !== step) {
      window.scrollTo(0, 0);
      // and the step is said (Dec 28, accessibility review): Next swapped the whole step while focus stayed on the button at the bottom
      // and nothing was announced, so someone using a screen reader heard nothing and had to go looking backwards for the new step.
      // Focus on the heading reads "How do you bet? Step 2 of 3"; Tab from there starts at the step's first control.
      heading.current?.focus({ preventScroll: true });
    }
    shownStep.current = step;
  }, [step]);
  // A fast double tap on Next (Jan 1): the second tap landed on the same spot, which by then was the next step's Next, or "Show my list".
  // It jumped over the stake step, or finished setup without ever showing "How Kismet works". The button takes no tap for a moment after
  // a step opens (it does not dim: nothing is loading).
  const [settling, setSettling] = useState(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (settle.current) clearTimeout(settle.current); }, []);
  function nextStep() {
    goTo(step + 1);
    setSettling(true);
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => setSettling(false), SETTLE_MS);
  }
  const [digest, setDigest] = useState(false);   // F12: morning email, explicit opt-in, off unless ticked
  const [custom, setCustom] = useState("");
  // An amount of their own that is already saved is in the field (Dec 28): after a reload it stood there only as grey hint text, with no
  // amount selected, as if it had been lost. Once they type, the field is theirs.
  const [customTyped, setCustomTyped] = useState(false);
  const [stakePicked, setStakePicked] = useState(false);
  const me = useMe();
  // picked on an earlier visit to this page (lib/onboarding/stake); picked before the account was known: kept under its name now
  useEffect(() => { if (stakePicked) rememberStakePicked(true); else if (stakeWasPicked()) setStakePicked(true); }, [me]);   // eslint-disable-line react-hooks/exhaustive-deps
  // the amount held before they began typing one of their own, to go back to if the box is emptied again
  const beforeTyping = useRef<{ usd: number; picked: boolean } | null>(null);
  const unchosen = !stakePicked && neverChosen(profile);
  const usual = unchosen ? DEFAULT_PROFILE.default_stake_usd : profile.default_stake_usd;
  const [error, setError] = useState<string | null>(null);
  // "You're offline…" goes when the connection is back (Jan 2): it stayed under the heading after reconnecting and followed the person
  // to the other steps, still telling them to check a connection that was fine. Only that line: a save that failed keeps its own.
  useEffect(() => {
    const back = () => setError((e) => (e === OFFLINE_TEXT ? null : e));
    addEventListener("online", back);
    return () => removeEventListener("online", back);
  }, []);

  async function finish(skipped: boolean) {
    if (started.current) return;
    // No connection (Dec 24): the save failed and the page still moved on, onto the browser's own "no internet" page, with setup not
    // saved. Stay here and say so; the same button works again once the connection is back. (onLine false is certain; true is not, so
    // a save that fails while it reads true goes on as before.)
    if (typeof navigator !== "undefined" && navigator.onLine === false) return setError(OFFLINE_TEXT);
    started.current = true;
    setBusy(true);
    // TOUR_KEY: the spotlight tour starts when setup was skipped and lands on Best bets. Finished setup, the last step just said the same things:
    // five more pop-ups stood between a new user and the first bet (Dec 23). Everyone can replay it from Account.
    try {
      if (skipped && (!next || next === "/")) localStorage.setItem(TOUR_KEY, "1");
      // Finished, not skipped: a tour left armed by an earlier "Skip setup" that could not go through (no connection, so they stayed
      // and did the steps) is called off. It ran over the list of someone who had just finished setup (Jan 2).
      else if (!skipped) localStorage.removeItem(TOUR_KEY);
    } catch { /* storage off */ }
    rememberDone(false);   // P9: setup done in this browser, so no "Choose your topics" banner after it
    setError(null);
    let topics: string[] | undefined;
    // The morning email they ticked. keepalive and a second try: the page moves on right below, which dropped a request still on its way, and
    // nothing said the email was off (Dec 25). It gets 2 s of its own before that; failing to save it never blocks setup.
    const email = digest && !DEMO_MODE
      ? fetchTwice("/api/digest/optin", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on: true }) }).catch(() => null)
      : null;
    try {
      // Signed in: wait until AuthBoot has switched to the account store, or the flag would land only in this browser.
      if (!DEMO_MODE) await within(repoReady, 8_000).catch(() => {});
      // Still not loaded (Jan 1): the save below would land only in this browser and read as done. The reminder on Today then never
      // tried again, and the next sign-in opened setup a second time. Said as a failed save instead, which leaves the reminder on.
      if (!isRepoReady()) throw new Error("the account had not loaded");
      // Topic taps may still be saving (80-400 ms each, in order). The landing filter is the list on the tiles, never the answer of
      // whichever save happened to come back first: wait for the saves (2 s at most, then send the list once more with keepalive).
      await settleTopicSaves(2_000);
      const p = await within(getRepo().profile.patch({ onboarded_at: new Date().toISOString(), 
        // the account's own row, now that it has loaded: Skip can be tapped before the screen has it
        ...stakeAtDone(getRepo().profileSnapshot(), stakePicked) }), 8_000);
      rememberDone(true);
      const list = pendingTopics() ?? p.favorite_topics;   // still pending after the cap: the chosen list; else the confirmed one
      if (list.length) topics = list;
    } catch (e) {
      console.error("[onboarding] could not save:", e);
      // The sports they picked still decide the list they land on (Jan 1): with none named here it opened on every sport, and the
      // "view" in that address also keeps the saved ones from being applied on the way.
      try { const list = pendingTopics() ?? getRepo().profileSnapshot().favorite_topics; if (list.length) topics = list; } catch { /* no list: every sport */ }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {   // the connection went while saving: same as above
        started.current = false;
        setBusy(false);
        return setError(OFFLINE_TEXT);
      }
      setError("Couldn't save your setup. You can change it any time in Settings.");
    }
    if (email) await within(email, 2_000).catch(() => {});
    const to = next && next !== "/" ? next : `/${toQuery(FilterState.parse({ view: "flags", favorites_only: topics ? true : undefined, topics }))}`;
    // F5: to land on the filtered Best bets, load the page fresh. A client navigation shows the route's loading
    // skeleton first and then swaps in the cards (layout shift); a full load arrives with the cards and the pill.
    // Replace, never push: setup is done, so Back from the list must not open it again. First step back over our own step entries.
    leaving.current = true;
    const depth = depthHere();
    forgetDepths();   // setup is over: a later visit in this tab starts counting afresh
    if (depth > 0) await new Promise<void>((done) => { addEventListener("popstate", () => done(), { once: true }); setTimeout(done, 600); history.go(-depth); });
    if (topics && !(next && next !== "/")) { location.replace(to); return; }
    router.replace(to);
    // A client navigation can stall (e.g. a route still compiling); fall back to a full page load.
    setTimeout(() => { if (location.pathname === "/onboarding") location.replace(to); }, 10_000);
  }

  // A choice on step 2 that could not be saved says so (Dec 28, interruption review). The save was fired and forgotten: with no
  // connection the choice was shown, then quietly undone, and setup finished as if it had been kept. Cleared by the next save that works.
  const saveChoice = (p: Parameters<ReturnType<typeof getRepo>["profile"]["patch"]>[0], failed?: () => void, saved?: () => void) => {
    // Tapped before the account has loaded (a slow connection, a refresh on step 2; Jan 1): the choice went to this browser's own
    // store, showed as chosen, and was quietly gone when the account arrived. It is shown at once as before, and sent again then.
    if (!isRepoReady()) void within(repoReady, 8_000).then(() => getRepo().profile.patch(p)).then(
      () => { saved?.(); setError((e) => (e === CHOICE_NOT_SAVED ? null : e)); },
      (e: unknown) => { failed?.(); if (!(e instanceof SignedOut)) setError(CHOICE_NOT_SAVED); },
    );
    getRepo().profile.patch(p).then(
      () => { saved?.(); setError((e) => (e === CHOICE_NOT_SAVED ? null : e)); },
      // signed out under the page: the "You're signed out" notice already says what to do, and "check your connection" would be wrong
      (e: unknown) => { if (isRepoReady()) failed?.(); if (!(e instanceof SignedOut)) setError(CHOICE_NOT_SAVED); },
    );
  };
  // "0" or "." in the Other field is no amount (Jan 1): it counted as a choice, so the never-chosen $100 lit up and the $10 was not saved at the end.
  // It is not a choice, and it does not undo one either (Jan 1, review): $100 tapped, then "0" typed in Other, marked nothing as chosen
  // again, and the end of setup wrote $10 over the $100 they had picked.
  // An amount whose save fails was still marked as chosen (Jan 1, review): the account's amount went back to the $100 nobody picked,
  // which now showed lit, and the end of setup kept it. A failed save leaves "chosen" as it was before the tap, unless a later tap
  // has succeeded since (`stakeTry`: only the newest try may undo).
  const stakeTry = useRef(0);
  const stakeSaved = useRef(false);   // some amount of theirs did reach the account
  const setStake = (usd: number) => {
    if (!(usd > 0)) return;
    if (stakeTry.current === 0) stakeSaved.current = stakePicked || stakeWasPicked();   // chosen before this visit's first tap
    const mine = ++stakeTry.current;
    setStakePicked(true); rememberStakePicked(true);
    saveChoice({ default_stake_usd: usd },
      () => { if (mine === stakeTry.current && !stakeSaved.current) { setStakePicked(false); rememberStakePicked(false); } },
      () => { stakeSaved.current = true; });
  };
  // Every key typed in "Other $" is saved, so "75" typed and then deleted left $7 on the account, with the box empty and no amount lit
  // (Jan 1). An emptied box goes back to what was there before the typing began.
  const typeStake = (text: string) => {
    if (!customTyped) beforeTyping.current = { usd: profile.default_stake_usd, picked: stakePicked };
    setCustomTyped(true); setCustom(text);
    const usd = otherStakeUsd(text);
    if (usd > 0) return setStake(usd);
    const was = beforeTyping.current;
    if (!was || profile.default_stake_usd === was.usd) return;
    setStakePicked(was.picked); rememberStakePicked(was.picked);
    saveChoice({ default_stake_usd: was.usd });
  };
  const choice = (on: boolean) =>
    `flex min-h-12 items-center rounded-button border px-4 py-3 text-left text-sm ${on ? "border-accent bg-accent-bg text-accent" : "border-border bg-input text-soft hover:border-accent-border hover:text-text"}`;

  return (
    <section data-setup="" data-ready={ready || undefined} className="mx-auto flex max-w-3xl flex-col gap-8 py-4 md:py-8">
      {/* A reload on step 2 or 3, on a slow phone (Jan 2): the server cannot see "#step-2", so "Step 1 of 3" stood there with nothing
          ticked for 4 s, until the code started and jumped to the right step. It read as the choices being lost. These two marks let
          the stylesheet see the address (:target) and hold the wrong step back until the code is here (globals.css). Fixed at the
          top of the screen, so the browser going to the mark scrolls nothing. They go once the code is here: left in, the phone's
          Back onto "#step-2" was the browser going to the mark, and it took the focus the step's heading had just been given. */}
      {!ready && <span id="step-2" data-step-mark="" aria-hidden className="pointer-events-none fixed left-0 top-0 h-0 w-0" />}
      {!ready && <span id="step-3" data-step-mark="" aria-hidden className="pointer-events-none fixed left-0 top-0 h-0 w-0" />}
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-1 items-center gap-2" role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step + 1} aria-label={`Step ${step + 1} of 3`}>
          {STEPS.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-track"}`} />)}
        </div>
        <button type="button" onClick={() => finish(true)} disabled={!ready || busy} className="min-h-11 rounded-button px-3 py-2 text-sm text-muted hover:text-text disabled:opacity-60">Skip setup</button>
      </div>

      {error && <p role="alert" className="rounded-button border border-border bg-muted-bg px-4 py-3 text-sm text-soft">{error}</p>}

      <header>
        {/* key: on a page the browser translated, React cannot change the number in place, and every step said "Step 1 of 3" (Dec 25) */}
        <p key={step} id="onboarding-step" className="text-sm text-muted">Step {step + 1} of 3</p>
        <h1 ref={heading} tabIndex={-1} aria-describedby="onboarding-step" className="outline-none mt-1 font-heading text-[28px] font-extrabold tracking-tight text-balance md:text-4xl">{STEPS[step].title}</h1>
        <p className="mt-2 text-muted">{STEPS[step].line}</p>
        {/* Whose account this is (Dec 27). "Email link" on the log-in page makes a new account for an address it has never seen, so a
            returning member with one letter wrong in their email landed here, in an empty Free account, with nothing to say why their
            plan and list were gone. The address is the clue, and Sign out the way back. Always two lines, and their height is kept while
            the address is on its way, so nothing below moves when it arrives. */}
        {step === 0 && !DEMO_MODE && (
          <form method="post" action="/api/auth/signout" data-testid="onboarding-account" className="mt-2 flex min-h-10 flex-col text-[13px] leading-5 text-faint">
            {account && loaded && <>
              {/* Jan 2: someone set up before (they opened "Choose your topics" later, or came back by a link) is not a new account:
                  the line told a member of months that their account was new. !busy: finishing sets the date, and the words stay put. */}
              <span data-testid="onboarding-whose">{again ? "Signed in as" : "New account for"} <span className="break-all font-medium text-soft">{account}</span>.</span>
              <span>Not your address? <button type="submit" className="-my-3.5 py-3.5 font-medium text-soft underline underline-offset-2 hover:text-text">Sign out</button></span>
            </>}
          </form>
        )}
      </header>

      {step === 0 && (
        <>
          {/* Reached with a keyboard (Tab), a topic was scrolled only just into the screen: under the Back/Next bar and the tab bar
              below it (Dec 28, accessibility review; about 14 of them were chosen unseen). Each keeps that much room under it. On the
              topics only, not the page: a page-wide allowance made the page jump in landscape when Next itself took focus. */}
          <div className="contents [&_button]:scroll-mb-40 [&_label]:scroll-mb-40 lg:[&_button]:scroll-mb-24 lg:[&_label]:scroll-mb-24">
            <TopicsPicker />
          </div>
          {!DEMO_MODE && (
            <label className="flex min-h-12 scroll-mb-40 items-start lg:scroll-mb-24 gap-3 rounded-button border border-border bg-input px-4 py-3 text-sm text-soft">
              <input type="checkbox" checked={digest} onChange={(e) => setDigest(e.target.checked)} className="mt-1 size-4 accent-accent" />
              <span><span className="block font-medium text-text">Email me a short morning list</span><span className="text-muted">Up to 5 bets in your topics, once a day. Turn it off any time from the email or on Alerts.</span></span>
            </label>
          )}
        </>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-8">
          <fieldset className="flex flex-col gap-2.5" data-testid="payout-pref">
            <legend className="mb-2.5 font-heading text-sm font-semibold text-soft">What kind of bets do you like?</legend>
            <div className="flex flex-wrap gap-2">
              {PAYOUT_PREFS.map((o) => (
                <button key={o.id} type="button" aria-pressed={profile.payout_pref === o.id} onClick={() => saveChoice({ payout_pref: profile.payout_pref === o.id ? null : o.id })}
                  className={`${choice(profile.payout_pref === o.id)} min-w-24 justify-center font-semibold`}>{o.label}</button>
              ))}
            </div>
            {/* Jan 2: the choices say "~1.3x" and "~2x", and what an "x" is was only explained a step later. Said here, where it is first met,
                in the same words the next step uses (“Pays 1.20x” means $10 comes back as $12 if it wins). */}
            <p data-testid="payout-pref-help" className="text-sm text-muted">{PAYOUT_X_MEANS} Safer bets win more often and pay less. Your list opens on the one you pick.</p>
          </fieldset>
          <fieldset className="flex flex-col gap-2.5">
            <legend className="mb-2.5 font-heading text-sm font-semibold text-soft">How much do you usually bet?</legend>
            <div className="flex flex-wrap gap-2">
              {STAKES.map((usd) => {
                const on = usual === usd;
                return <button key={usd} type="button" aria-pressed={on} onClick={() => { setCustom(""); setCustomTyped(false); setStake(usd); }} className={`${choice(on)} min-w-20 justify-center tabular-nums`}>{money(usd)}</button>;
              })}
              <label className="flex items-center gap-2 rounded-button border border-border bg-input px-4 text-sm text-muted focus-within:border-accent">
                Other $
                <input inputMode="decimal" /* with the point: "7.50" typed on the digits-only pad lost it and saved $750 (Dec 27) */ value={customTyped || STAKES.includes(usual) ? custom : String(usual)} placeholder="—"
                  onChange={(e) => typeStake(otherStakeText(e.target.value))}
                  aria-label="Other stake in dollars" className="w-20 bg-transparent py-3 text-base text-text tabular-nums placeholder:text-muted focus:outline-none" />
              </label>
            </div>
            <p className="text-sm text-muted">Filled in for you when you save a bet you placed.</p>
          </fieldset>
        </div>
      )}

      {step === 2 && (
        <ol className="flex flex-col divide-y divide-border border-y border-border">
          {explain(venue).map((t) => (
            <li key={t.title} className="grid gap-1.5 py-5 md:grid-cols-[220px_1fr] md:gap-8">
              <h2 className="font-heading text-lg font-semibold">{t.title}</h2>
              <p className="max-w-prose leading-relaxed text-muted">{t.body}</p>
            </li>
          ))}
        </ol>
      )}

      {/* The bar sits on top of the phone's tab bar, by that bar's real height (Dec 28). It used to assume 49 px, and to drop even
          that from 768 px wide, where the tab bar is still there (it goes at 1024): on a phone held sideways, or a tablet, Next was
          under the tabs and "Skip setup" was the only way on. With larger text the tabs grow, and covered Next's lower edge. Until
          the height is measured, the old allowance stands in (now up to 1024 px too). */}
      <div data-testid="onboarding-bar" style={tabsH == null ? undefined : { bottom: tabsH, paddingBottom: "1rem" }}
        className="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-3 border-t border-border bg-background px-4 pb-[calc(1rem+53px+max(env(safe-area-inset-bottom),14px))] pt-4 md:mx-0 md:px-0 lg:pb-4">
        {step > 0
          ? <button type="button" onClick={() => goTo(step - 1)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-button px-4 text-sm text-muted hover:text-text">Back</button>
          // Before the page's code is running every control here is dimmed and takes no tap: on a slow phone that is three seconds of a
          // page that looks ready and answers nothing, without a word (Jan 2). The words come only if it lasts (globals.css: setup-wait),
          // in the empty place beside the button, so a fast phone never sees them and nothing moves.
          : !ready ? <span data-testid="setup-wait" className="setup-wait text-sm text-muted">One moment…</span> : <span />}
        {/* not ready until hydration, like the topic tiles and "Skip setup" (a tap on the server HTML is dropped): dimmed and cursor-wait */}
        <button type="button" onClick={() => (step < 2 ? nextStep() : finish(false))} disabled={!ready || busy || settling}
          className={`rounded-button bg-accent px-5 py-3 text-sm font-semibold text-on-accent enabled:hover:bg-accent-hover ${!ready || busy ? "cursor-wait opacity-60" : ""}`}>
          {/* busy on any step: "Skip setup" saves and opens the list too, and this button said "Next" the whole time (Jan 1) */}
          {busy ? OPENING : step < 2 ? "Next" : "Show my list"}
        </button>
      </div>
    </section>
  );
}
