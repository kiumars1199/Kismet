"use client";
// Sign-in / sign-up form (docs/08): Google first (when enabled), then tabs "Password" (default) and "Email link".
// /login signs in, /signup creates an account (Supabase emails a confirmation link). The 18+/Terms box gates every
// way in. Answers never say whether an address has an account (the server words them that way too).
import Link from "next/link";
import { keepResetNext } from "@/lib/auth/reset-next";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { btn, btnPrimary, input } from "@/components/kit";
import { EMAIL_NO_ENDING, EMAIL_WRONG, emailProblem, suggestEmail } from "@/lib/auth/email-typo";
import { ADDRESS_REFUSED } from "@/lib/auth/refused";
import { firstFormSincePageLoad, recallEmailWait, rememberEmailWait } from "@/lib/auth/email-wait";
import { carriedEmail, keepDraft, recallDraft } from "@/lib/auth/form-draft";
import { OUR_SIDE, failureWords } from "@/lib/auth/our-side";
import { IN_APP_HOW, IN_APP_LINK, IN_APP_WAY_OUT, inAppBrowser, inAppGoogleLine } from "@/lib/auth/in-app";
import { inboxLink } from "@/lib/auth/inbox-link";
import { calmDestination, useSignedInElsewhere } from "@/components/auth/useSignedInElsewhere";
import { currentMe, loadMe, useMe } from "@/lib/me";
import { fetchEnds } from "@/lib/fetchEnds";

/** Google sign-in shows only once the owner has configured the provider in Supabase (else it 400s). */
const GOOGLE = process.env.NEXT_PUBLIC_GOOGLE_AUTH === "1";
const PASSWORD_MIN = 8, PASSWORD_MAX = 72;   // lib/auth/password.ts (server-only module)

type Mode = "login" | "signup";
type Tab = "password" | "link";
const TABS: readonly { value: Tab; label: string }[] = [
  { value: "password", label: "Password" },
  { value: "link", label: "Email link" },
];
/** /signup with no answer from the server (offline, a dropped request): it said "Couldn't sign you in" to someone creating an account. */
export const SIGNUP_FAILED = "Couldn't create your account. Check your connection and try again.";
/** Shown on Sign up and Log in when the browser reports cookies are off. */
export const COOKIES_OFF = "Your browser is blocking cookies, so Kismet can't keep you signed in. Turn cookies on for this site, then reload this page.";
export const RESET_SENT = "If that email has an account, we sent a reset link. Open it within 15 minutes, on any device.";

/** The page was opened with a message ("That link didn't work", the Terms), and the email they then asked for is on its way (Jan 1).
 *  The message stayed in the address, so when the phone loaded the tab again (a look at the mail app and back is enough) the page
 *  opened on that old message and an empty form, and "Check your email" was gone: the very people whose first link had failed were
 *  the ones left wondering whether the second was sent. The message has done its work; it leaves the address. */
function dropErrorMark() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("error")) return;
    url.searchParams.delete("error");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  } catch { /* the address stays as it was */ }
}

const post = (url: string, body: unknown) =>
  fetchEnds(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
export { OUR_SIDE };   // its words and rule: lib/auth/our-side.ts (shared with the new-password forms)
const errorOf = failureWords;

/** Under "Wrong email or password.": for an account made with an email link or with Google, which has no password to get right. */
export const NO_PASSWORD_YET = "Signed up with an email link or Google? Then there's no password to type.";
/** "Forgot password?" with something typed that is not a whole email address. */
export const FORGOT_BAD_EMAIL = "That email address looks incomplete. Fix it, then choose “Forgot password?” again.";
/** "Forgot password?" when the request never got an answer. */
export const RESET_NOT_SENT = "Couldn't send the reset link. Check your connection and try again.";
/** After "Create account", for someone who already has one (Dec 24): the server answers the same for every address, so nobody can test which
 *  emails have accounts. For an existing account no email was sent, and this line said so. Since Dec 27 that account is sent a sign-in link
 *  (app/api/auth/password/route.ts), so the email does come and it signs them in; the password is the quicker way if they know it. The
 *  line is shown to everyone, so it says nothing about this address. */
export const HAVE_ACCOUNT = "Already have an account with this email? The link we sent signs you in. Or";
export const HAVE_ACCOUNT_LINK = "log in with your password";
/** Where a tap on the button goes before this page's scripts have arrived: a mark in the address, nothing else. See `EarlyTap` below. */
export const EARLY_MARK = "sending";
/** Said 10 s after a tap that the page could not act on, because its scripts never arrived. */
export const EARLY_LATE = "This is taking longer than it should.";
export const EARLY_AGAIN = "Open this page again";
/** The same, for the two other things on Log in that need no typing first, so they are the likeliest to be tapped at once (Dec 26):
 *  "Forgot password?" and the "Email link" tab. */
export const EARLY_FORGOT = "forgot", EARLY_LINK = "email-link";
/** "Email link" and then the button, both tapped before the scripts (Dec 28). The address holds one mark, so the button's replaced the
 *  tab's: when the scripts arrived the PASSWORD form was sent, with no password, and the person got "Please fill out this field" on a box
 *  they had chosen not to use. After the tab's mark the button now leads to this one, which means both: that tab, then send. */
export const EARLY_LINK_SEND = "email-link-sending";
/** And for "Show" in the password box. */
export const EARLY_SHOW = "show-password";
/** "Check your email": the button that sends another link, how long it waits first, and what it says once sent. */
export const RESEND = "Send it again";
/** While it is held for the first minute (Dec 27): a greyed "Send it again" that did nothing when tapped looked broken. It says when. */
export const RESEND_WAIT = "Send it again in a minute";
export const RESEND_AFTER_MS = 60_000;
export const RESENT = "Sent again. Open the newest email.";
/** Under the email field, once, when the address looks like a slip (lib/auth/email-typo.ts). */
export const TYPO_ASK = "Did you mean:";
export const TYPO_KEEP = "Tap it to fix. If yours is right, press the button again.";
/** "Forgot password?" while its email is being asked for, and how long a second tap for the same address is answered without sending again. */
export const FORGOT_SENDING = "Sending…";
export const FORGOT_HOLD_MS = 30_000;
/** The answer to that second tap. Like the first, it does not say whether the address has an account. */
export const RESET_HELD = "We already asked for that link a moment ago. If that email has an account, it is on its way: check your inbox and spam folder.";
/** Under "Check your email": what to do when it doesn't show up. */
export const EMAIL_HINT = "Not there after a minute? Look in your spam folder, and check the address above for a typo.";

/** `termsAsked`: the server sent this visitor back because the account has never accepted the Terms (?error=terms).
 *  `startTab`: the tab the form opens on. "link" after an emailed link that failed: a new link is what they came for. */
/** How long the "Did you mean …?" question must have been on screen before a press of the button counts as an answer to it. */
export const TYPO_READ_MS = 500;

export function LoginForm({ next, error: initialError, mode = "login", termsAsked = false, startTab = "password" }: { next: string; error?: string; mode?: Mode; termsAsked?: boolean; startTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(startTab);
  const [accept, setAccept] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "sent" | "confirm">("idle");
  const [error, setError] = useState(initialError ?? "");
  const [note, setNote] = useState("");
  const [termsError, setTermsError] = useState(false);
  // The password was refused (Dec 28). Many accounts have no password at all: they were made with an email link or with Google, and
  // "Wrong email or password." was all such a person got, however many times they tried. Under it now is the way on that works for
  // them. Shown after every refusal alike, so it says nothing about whether the address has an account. It holds the refusal's own
  // message and shows only while that is the message on screen: never under a later one ("Couldn't send the reset link…").
  const [refused, setRefused] = useState("");
  const [canResend, setCanResend] = useState(false);
  const [resend, setResend] = useState<"idle" | "busy">("idle");
  const [resendNote, setResendNote] = useState("");
  const base = useId();
  const ids = { terms: `${base}terms`, email: `${base}email`, pw: `${base}pw`, hint: `${base}hint`, err: `${base}err`, panel: `${base}panel`, tab: (t: Tab) => `${base}tab-${t}` };
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ password: null, link: null });

  // What was typed, filled in by a password manager, or ticked before this page's scripts were ready (a slow phone: the form is on screen
  // a second or more earlier). The boxes hold it and this form did not know: at the next tap the boxes were emptied and the tick was
  // gone, so "Log in" had nothing to send (Dec 25). Read once, when the scripts arrive.
  useEffect(() => {
    const box = (id: string) => document.getElementById(id) as HTMLInputElement | null;
    const e = box(ids.email)?.value, p = box(ids.pw)?.value;
    if (e) setEmail((v) => v || e);
    if (p) setPassword((v) => v || p);
    if (box(ids.terms)?.checked) setAccept(true);
    setInApp(inAppBrowser(navigator.userAgent, (navigator as Navigator & { standalone?: boolean }).standalone === true));
    setNoCookies(navigator.cookieEnabled === false);
    // The button was tapped before these scripts arrived (see the button, below): the tap is in the address. It is taken out of it, and the
    // form is sent once the button is a real one. Only with an email in the box: never a "fill this in" on a page opened with the mark.
    const take = () => {
      const mark = window.location.hash.slice(1);
      if (mark !== EARLY_MARK && mark !== EARLY_FORGOT && mark !== EARLY_LINK && mark !== EARLY_SHOW && mark !== EARLY_LINK_SEND) return;
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      if (mark === EARLY_SHOW) return setShow(true);
      const kind = mark === EARLY_MARK ? (box(ids.email)?.value ? "send" : null) : mark === EARLY_FORGOT ? (mode === "login" ? "forgot" : null)   /* Sign up has no such button, and nowhere to answer */
        : mark === EARLY_LINK_SEND && box(ids.email)?.value ? "link-send" : "link";   // no email typed: the tab opens, and nothing is sent
      if (kind) setEarly((was) => ({ kind, n: (was?.n ?? 0) + 1 }));
      // The button tapped early with no email typed (Jan 2): "One moment…" showed for three seconds and then nothing did, with no word on
      // what was missing. Nothing is sent and no error is raised (this can also be a page opened with the mark): the cursor goes to the
      // email box, which is what is wanted next either way.
      // Not when they are already in a box (review): someone who tapped the button and then began the password would have had the
      // rest of it typed, in clear letters, into the email box.
      else if (mark === EARLY_MARK && !(document.activeElement instanceof HTMLInputElement)) box(ids.email)?.focus();
    };
    take();
    setReady(true);
    // And one that lands a moment later: these scripts have started, but the page still shows the links for an instant, until it is drawn
    // again with real buttons. A tap in that instant put the mark in the address after it had been looked for, and stayed there (Dec 26).
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Inside TikTok's or Instagram's own browser Google refuses to sign anyone in (lib/auth/in-app.ts): its button ended on a Google error
  // page. There the form says so and points to the email form and the phone's real browser. Known only once the scripts run (the page is
  // made ahead of time, the same for everyone); "Try Google anyway" brings the button back, should we ever read a browser wrongly.
  const [inApp, setInApp] = useState<string | null>(null);
  // Cookies turned off (Safari's "Block All Cookies", a browser set to refuse them): signing in looked like it worked and the next page
  // was signed out again, with no reason given. The browser says so itself; the form still works for anyone it is wrong about.
  const [noCookies, setNoCookies] = useState(false);
  const [googleAnyway, setGoogleAnyway] = useState(false);
  // The same gap, for the button: tapped before the scripts were ready, the browser sent the form itself, which loads the page again with
  // every box empty and the tick gone (Dec 25). Until then the button is a plain one: an early tap does nothing, and the form stays as
  // filled. (Google's button is a real form post and works either way.)
  const [ready, setReady] = useState(false);
  // That early tap did nothing at all: no sign of it, and when the scripts arrived the form sat there as if never pressed. On a weak signal
  // the page is on screen about five seconds before its scripts, and a password manager fills both boxes in one tap (Dec 26). The tap is
  // kept now. Until the scripts arrive the button is a link to a mark in the address (#sending: no page load, nothing sent, the boxes as
  // they are), which shows "One moment…" by itself; when they arrive the form is sent, once, as if tapped then.
  const [early, setEarly] = useState<{ kind: "send" | "forgot" | "link" | "link-send"; n: number } | null>(null);
  const pwForm = useRef<HTMLFormElement | null>(null);
  const linkForm = useRef<HTMLFormElement | null>(null);
  const sendLinkNext = useRef(false);
  useEffect(() => {
    if (!ready || !early) return;
    if (early.kind === "send") pwForm.current?.requestSubmit();   // the same checks and the same handler as a tap
    else if (early.kind === "forgot") void forgot();   // with no email typed yet it asks for one, as a tap does
    else if (early.kind === "link-send" && tab === "link") linkForm.current?.requestSubmit();   // already on that tab (a failed link opens Log in on it)
    else { sendLinkNext.current = early.kind === "link-send"; pick("link"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, early]);
  // …and once the "Email link" form is the one on the page, it is sent, once, as if its button were tapped then.
  useEffect(() => {
    if (tab !== "link" || !sendLinkNext.current) return;
    sendLinkNext.current = false;
    linkForm.current?.requestSubmit();
  }, [tab]);

  // A slip in the address (gmial.com, gmail.con) sends the email nowhere. Asked once per address, when they press the button: tapping the
  // suggestion fixes it, pressing the button again sends what they typed.
  const [typo, setTypo] = useState<string | null>(null);
  const askedTypo = useRef("");
  const askedTypoAt = useRef(0);
  const heldForTypo = () => {
    const typed = email.trim();
    const fix = suggestEmail(typed);
    if (fix && askedTypo.current !== typed) {
      askedTypo.current = typed;
      askedTypoAt.current = Date.now();
      setTypo(fix);
      setError(""); setNote("");
      return true;
    }
    // The second tap of a double tap is not "send what I typed" (Jan 1): the question had been on screen for a fifth of a second, and
    // the email went to gmial.com. A press this soon after the question appeared is held too.
    if (fix && Date.now() - askedTypoAt.current < TYPO_READ_MS) return true;
    // An address that can't be one ("sam@example", no ending): the server's answer is one line for the email and the password together,
    // which did not say which to fix. Said here, about the email, and nothing is sent.
    const wrong = emailProblem(typed);
    if (!wrong) return false;
    setTypo(null); setNote("");
    setError(wrong);
    emailBox.current?.focus();   // also when the same refusal is already up (a second press with the same address): nothing changes then, so nothing else would move the focus
    return true;
  };

  // Logging in with a password does not ask for the 18+ and Terms tick again (Dec 25): the account accepted them when it was made, and that
  // is stored with it (docs/08: the box is a sign-up requirement). Until now every log-in stopped on "Tick this box to continue." The server
  // still refuses an account that never accepted, with or without this page (lib/auth/finish.ts): it sends them back here with
  // `termsAsked`, and then the tick is needed. Google and the email link can make a NEW account, so they still need it every time.
  const tickOptional = mode === "login" && tab === "password" && !termsAsked;
  const needTerms = (e: FormEvent) => {
    if (accept) return false;
    e.preventDefault();
    setTermsError(true);
    document.getElementById(ids.terms)?.focus();
    return true;
  };

  // "Send it again" under "Check your email": a sign-in link to the same address (for a new password account it confirms the email too).
  // "Check your email" comes back after a reload of the tab (lib/auth/email-wait.ts): it was an empty form again, with nothing saying an
  // email had been sent. Not when the page was opened with a message to show (a link that failed, the Terms): that is what they need to see.
  useEffect(() => {
    const inSite = !firstFormSincePageLoad();
    if (initialError || termsAsked) { drafting.current = true; return rememberEmailWait(null); }
    const w = recallEmailWait(mode, undefined, undefined, inSite);
    if (!w) {
      // the half-filled form, after a reload of the tab (lib/auth/form-draft.ts): the address, and the tab they had chosen
      const carried = carriedEmail(mode, inSite);   // before recallDraft: it clears what it will not bring back
      const d = recallDraft(mode);
      if (d) { setEmail((v) => v || d.email); setTab(d.tab); }
      // the address typed on the other form, come from by a tap ("Already have an account? Log in"): it had to be typed again (Jan 2)
      else if (carried) setEmail((v) => v || carried);
      drafting.current = true;
      return;
    }
    setEmail(w.email);
    setState(w.state);
    drafting.current = true;   // for when they go back to the form from here ("use a different email")
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the page as it opened
  }, []);
  // kept as they type and switch tabs; dropped once the email is on its way (that screen is kept by itself)
  const drafting = useRef(false);
  useEffect(() => {
    if (state === "sent" || state === "confirm") return keepDraft(null);
    if (drafting.current) keepDraft({ email, tab, mode });
  }, [email, tab, mode, state]);
  const waiting = state === "sent" || state === "confirm";
  useEffect(() => {
    if (!waiting || canResend) return;
    const t = setTimeout(() => setCanResend(true), RESEND_AFTER_MS);
    return () => clearTimeout(t);
  }, [waiting, canResend]);
  async function sendAgain() {
    setResend("busy"); setResendNote("");
    const res = await post("/api/auth/magic-link", { email: email.trim(), accept: true, next });
    setResend("idle");
    if (res?.ok) { setCanResend(false); return setResendNote(RESENT); }
    setResendNote(await errorOf(res, "Couldn't send it. Check your connection and try again."));
  }

  async function sendLink(e: FormEvent) {
    e.preventDefault();
    if (needTerms(e) || heldForTypo()) return;
    setState("busy");
    setError("");
    const res = await post("/api/auth/magic-link", { email: email.trim(), accept: true, next });
    if (res?.ok) { setCanResend(false); rememberEmailWait({ state: "sent", email: email.trim(), mode }); dropErrorMark(); justSent.current = true; return setState("sent"); }
    setState("idle");
    setError(await errorOf(res, "Couldn't send the link. Check your connection and try again."));
  }

  async function withPassword(e: FormEvent) {
    e.preventDefault();
    if ((!tickOptional && needTerms(e)) || heldForTypo()) return;
    setState("busy");
    setError("");
    setNote("");
    setRefused("");
    const action = mode === "signup" ? "signup" : "signin";
    // `accept` is what the box says: never "ticked" for someone who logged in without ticking it
    const res = await post("/api/auth/password", { action, email: email.trim(), password, accept: tickOptional ? accept : true, next });
    if (res?.ok && action === "signup") { setPassword(""); setCanResend(false); rememberEmailWait({ state: "confirm", email: email.trim(), mode }); dropErrorMark(); justSent.current = true; return setState("confirm"); }
    const body = res?.ok ? ((await res.json().catch(() => null)) as { to?: string } | null) : null;
    if (body?.to) { left.current = true; return window.location.assign(body.to); }   // full load: the server renders with the new session
    setState("idle");
    const said = await errorOf(res, mode === "signup" ? SIGNUP_FAILED : "Couldn't sign you in. Check your connection and try again.");
    setRefused(action === "signin" && res?.status === 401 ? said : "");
    setError(said);
  }

  // Back to this page after logging in (Dec 26). The server sends a signed-in person on from here (AuthPage), but Back shows the copy
  // of the page the browser kept, and the server is not asked. Two ways that went wrong:
  // 1. The copy is the page as first sent: the Log in form again, inside the signed-in app (its header and tabs). The page now does what
  //    the server would: once it knows the visitor is signed in, it sends them on. `replace`, so Back does not land here again.
  // 2. A phone keeps the page exactly as it was left: the button still said "One moment…", dimmed for good, over the email and password
  //    they had typed. That copy is loaded afresh, and the server sends them on. Only after a log-in that worked: nothing typed is lost.
  const left = useRef(false);
  // Opened by a tap inside the app, the page brings along who it thinks is signed in, and Log in is often where they were sent because that
  // session has just ended elsewhere. So an answer older than this form is asked for again; one that came since is new.
  const [knownBefore] = useState(() => !!currentMe());
  const signedIn = !!useMe()?.user;
  useEffect(() => {
    // `left`: this form's own log-in is already on its way. `waiting` ("Check your email"): the link they open signs them in and takes them to
    // setup; going to Today from here at that moment cut it short (Dec 26). useSignedInElsewhere looks after that screen.
    if (!signedIn || left.current || waiting) return;
    let off = false;
    const go = (user: unknown) => { if (user && !off && !left.current) window.location.replace(calmDestination(next)); };
    if (knownBefore) void loadMe(true).then((now) => go(now?.user));
    else go(true);
    return () => { off = true; };
  }, [signedIn, next, knownBefore, waiting]);
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted && left.current) window.location.reload(); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  const [resetTo, setResetTo] = useState("");   // the address the reset link went to (the box can be edited afterwards)
  const resetInbox = inboxLink(resetTo);
  // While the reset email is being asked for, the button that was pressed says so (Jan 1). It used to look untouched while the big
  // button above it read "One moment…", as if a log-in were under way.
  const [forgetting, setForgetting] = useState(false);
  const sentReset = useRef({ to: "", at: 0 });
  async function forgot() {
    const el = document.getElementById(ids.email) as HTMLInputElement | null;
    setError("");
    if (!email.trim() || !el?.checkValidity()) {
      // An address was typed, but not a whole one ("sam@", "not-an-email"): it was told to "enter your email", which it had (Jan 2).
      setNote(email.trim() ? FORGOT_BAD_EMAIL : "Enter your email above, then choose “Forgot password?” again.");
      el?.focus();
      return;
    }
    if (heldForTypo()) return;   // "sam@gmial.com": it said a link was on its way, to an address that isn't theirs (Dec 29)
    // Tapped again for the address a link just went to (Jan 1): each tap sent another email and used one of the five an address gets
    // in 15 minutes, so a few impatient taps ended on "Too many reset emails". Within half a minute the answer is the one already
    // given; nothing more is sent.
    if (sentReset.current.to === email.trim() && Date.now() - sentReset.current.at < FORGOT_HOLD_MS) return setNote(RESET_HELD);   // other words than the first answer: the tap is seen, and heard, to have done something
    setNote("");
    setState("busy");
    setForgetting(true);
    const res = await post("/api/auth/reset", { email: email.trim() });
    setForgetting(false);
    setState("idle");
    // Same answer whether or not the address has an account; only a rate limit or a bad address says otherwise. And only when the
    // server answered: with no connection (or the server down) this said "we sent a reset link" and the person waited for an email
    // that was never asked for (Dec 25).
    if (!res?.ok) return setError(await errorOf(res, RESET_NOT_SENT));
    setResetTo(email.trim());
    sentReset.current = { to: email.trim(), at: Date.now() };
    setNote(RESET_SENT);
    keepResetNext(next);   // where they were headed: the new-password page offers it instead of only Today
  }

  const pick = (t: Tab) => { setTab(t); setError(""); setNote(""); setRefused(""); };
  function onTabKey(e: KeyboardEvent<HTMLButtonElement>) {
    const i = TABS.findIndex((t) => t.value === tab);
    const to = e.key === "ArrowRight" ? TABS[(i + 1) % TABS.length] : e.key === "ArrowLeft" ? TABS[(i - 1 + TABS.length) % TABS.length]
      : e.key === "Home" ? TABS[0] : e.key === "End" ? TABS[TABS.length - 1] : undefined;
    if (!to) return;
    e.preventDefault();
    pick(to.value);
    tabRefs.current[to.value]?.focus();
  }

  useSignedInElsewhere(state === "sent" || state === "confirm", next);

  // A refusal that is about the email address (Jan 1, accessibility read): it was written at the top of the form and the box it is
  // about knew nothing of it. A screen reader's user heard the words and then had to find the box; now the box is marked wrong, is
  // described by those words, and takes the focus, which is where the fix is typed.
  const emailBox = useRef<HTMLInputElement>(null);
  const emailBad = error === EMAIL_WRONG || error === EMAIL_NO_ENDING || error === ADDRESS_REFUSED;
  useEffect(() => { if (emailBad) emailBox.current?.focus(); }, [emailBad]);
  // "Use a different email" is inside the card it takes away: the focus fell to the top of the page with it. It goes to the email box.
  const toEmail = useRef(false);
  useEffect(() => { if (state === "idle" && toEmail.current) { toEmail.current = false; emailBox.current?.focus(); } }, [state]);

  // Shown 10 s after a tap the page could not act on (its scripts never came). A link to this page without the mark the tap left in the
  // address, not "reload": a reload keeps the mark, so the page would open already saying "One moment…", or send a half-restored form.
  const lateNote = <>{EARLY_LATE} <a href={`/${mode === "signup" ? "signup" : "login"}${next && next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-accent-hover underline underline-offset-4">{EARLY_AGAIN}</a>.</>;

  // A refusal is written at the top of the form. On a phone, with the keyboard up and the page scrolled to the password box, "Wrong
  // email or password." arrived above the screen: the button went back to "Log in" and nothing else seemed to happen (Jan 1). It is
  // brought into view. "nearest": a page that already shows it does not move.
  useEffect(() => {
    if (error) document.getElementById(ids.err)?.scrollIntoView?.({ block: "nearest" });
  }, [error, ids.err]);

  // "Check your email" takes the focus the button had (Dec 28, accessibility review). The form, and the button that was pressed, are
  // gone when it appears, so focus fell to the top of the page, and a card that arrives already filled in is not reliably read out:
  // with a screen reader, pressing "Create account" was followed by silence. Only right after sending, not when the card comes back
  // on a reload.
  const justSent = useRef(false);
  const sentHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if ((state !== "sent" && state !== "confirm") || !justSent.current) return;
    justSent.current = false;
    sentHeading.current?.focus({ preventScroll: true });
  }, [state]);

  if (state === "sent" || state === "confirm") {
    const inbox = inboxLink(email);
    return (
      <div role="status" className="flex flex-col gap-3 rounded-card border border-accent-border bg-accent-bg p-5">
        <h2 ref={sentHeading} tabIndex={-1} className="text-lg font-semibold text-accent-soft outline-none">Check your email</h2>
        {/* break-words as well as "anywhere": Safari before 15.4 (older iPhones) does not know "anywhere" and would let it run out again. */}
        {/* The address breaks wherever it must (Jan 2): a long one has no spaces, so it ran out of the card and made the whole page wider
            than the screen (46 characters at 390 px), cut off for the very person checking it for a typo. */}
        <p className="text-sm leading-relaxed text-accent-softer">
          {/* Dec 26: the emailed links finish in any browser (supabase/templates), so none of these ask for this one. Inside TikTok's or
              Instagram's browser (lib/auth/in-app.ts) it says where the link opens: not back here. */}
          {state === "sent" ? (
            inApp ? <>We sent a sign-in link to <span data-sent-to className="break-words font-medium text-accent-soft [overflow-wrap:anywhere]">{email}</span>. {IN_APP_LINK}</>
              : <>We sent a sign-in link to <span data-sent-to className="break-words font-medium text-accent-soft [overflow-wrap:anywhere]">{email}</span>. Open it on any device.
              It works once and expires in 15 minutes.</>
          ) : (
            inApp ? <>To finish, confirm your email: open the link we sent to <span data-sent-to className="break-words font-medium text-accent-soft [overflow-wrap:anywhere]">{email}</span>. {IN_APP_LINK}</>
              : <>To finish, confirm your email: open the link we sent to <span data-sent-to className="break-words font-medium text-accent-soft [overflow-wrap:anywhere]">{email}</span>, on
              any device, and you&apos;re signed in there. It works once and expires in 15 minutes.</>
          )}
        </p>
        {/* one tap to the inbox, for the web mail we can tell from the address. A new tab: this page, and "Send it again", stay here.
            noreferrer: the mail provider is not told which page sent them. */}
        {inbox && (
          <a data-testid="open-inbox" href={inbox.href} target="_blank" rel="noopener noreferrer" className={`${btnPrimary} min-h-12 w-fit text-[15px]`}>
            {inbox.label}
          </a>
        )}
        {/* the email is the one step we can't see: most "it never came" is the spam folder, or a typo in the address shown above */}
        <p data-testid="email-hint" className="text-sm leading-relaxed text-accent-softer">{EMAIL_HINT}</p>
        {state === "confirm" && (
          <p data-testid="have-account" className="text-sm leading-relaxed text-accent-softer">
            {HAVE_ACCOUNT}{" "}
            <Link href={next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`}
              // The address goes with them (Jan 2), as it does from the link under the form: this screen had dropped it, so Log in
              // opened empty and it was typed a second time, on a phone.
              onClick={() => keepDraft({ email, tab: "password", mode })}
              className="py-3.5 font-semibold text-accent-hover underline underline-offset-4">{HAVE_ACCOUNT_LINK}</Link>{/* a link in a sentence: its 44px to tap comes from padding, which (unlike a box 44px tall) leaves the line where it was. The box pushed this paragraph's second line down, away from its first (Dec 26). */}
          </p>
        )}
        {/* Dec 24: the only way to get another email was "Use a different email" and typing the same address again. Sending is held for a
            minute first: the mail provider refuses a second email to an address sooner than that, and most arrive within it. */}
        <div className="flex flex-wrap items-center gap-x-5">
          <button type="button" data-testid="resend-email" disabled={!canResend || resend === "busy"} onClick={sendAgain}
            className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-accent-hover underline-offset-4 enabled:hover:underline disabled:cursor-not-allowed disabled:opacity-50">
            {resend === "busy" ? "Sending…" : canResend ? RESEND : RESEND_WAIT}
          </button>
          <button type="button" className="inline-flex min-h-11 w-fit items-center text-sm text-accent-hover underline-offset-4 hover:underline" onClick={() => { rememberEmailWait(null); toEmail.current = true; setState("idle"); setResend("idle"); setResendNote(""); }}>
            Use a different email
          </button>
        </div>
        {resendNote && <p data-testid="resend-note" role="status" className="text-sm text-accent-softer">{resendNote}</p>}
      </div>
    );
  }

  const busy = state === "busy";
  const emailField = (
    <>
      <label htmlFor={ids.email} className="text-xs font-medium text-muted">Email</label>
      <input
        id={ids.email} ref={emailBox} type="email" required autoComplete="email" inputMode="email" placeholder="you@example.com"
        aria-invalid={emailBad || undefined} aria-describedby={emailBad ? ids.err : undefined}
        value={email} onChange={(e) => { setEmail(e.target.value); setTypo(null); }} className={input}
      />
      {/* The question used to arrive as a new part of the page that already held its words, which a screen reader does not reliably
          read out: "Create account" was pressed, nothing was sent, and nothing was said (Jan 1, accessibility read). The part that
          speaks is always here, and the words come into it. Empty, it takes no room: the margin takes back the form's own gap. */}
      <div aria-live="polite" className={typo ? undefined : "-mt-1.5 md:-mt-3"}>
        {typo && (
          <p data-testid="email-typo" className="flex flex-wrap items-center gap-x-1.5 text-[13px] leading-snug text-soft">
            {TYPO_ASK}
            {/* the button goes with the question it answers: the focus it had goes to the box it corrected */}
            <button type="button" data-testid="email-typo-fix" onClick={() => { setEmail(typo); setTypo(null); emailBox.current?.focus(); }}
              className="inline-flex min-h-11 items-center break-all text-left font-semibold text-accent-hover underline underline-offset-4">{typo}</button>
            <span className="basis-full text-xs text-muted">{TYPO_KEEP}</span>
          </p>
        )}
      </div>
    </>
  );
  const terms = (
    <div className="flex flex-col gap-0.5 md:gap-1.5">
      <label htmlFor={ids.terms} className="flex cursor-pointer items-start gap-3 rounded-input border border-border bg-surface p-2 [@media(max-height:700px)]:py-1.5 text-[13px] md:p-4 md:text-sm leading-snug md:leading-relaxed text-soft has-[:focus-visible]:border-accent-border">
        <input
          id={ids.terms} type="checkbox" checked={accept} required={!tickOptional || (GOOGLE && !ready)} aria-invalid={termsError && !accept}
          /* With Google on, the box belongs to Google's form: the browser itself sends the tick with it. (A hidden field carried it, and a
             button tapped before the scripts were ready sent that field empty: "tick the box" to someone who had ticked it. Dec 25.) */
          {...(GOOGLE ? { name: "accept", form: `${ids.terms}-google` } : {})}
          aria-describedby={termsError && !accept ? `${ids.terms}-error` : undefined}
          onChange={(e) => { setAccept(e.target.checked); setTermsError(false); }}
          className="mt-0.5 size-5 flex-none accent-[var(--accent)]"
        />
        <span>I&apos;m 18 or older and agree to the Terms and Privacy Policy.</span>
      </label>
      {/* outside the label: their own 44 px targets that never share the checkbox's hit area */}
      <p className="flex flex-wrap gap-x-5 text-sm">
        <Link href="/terms" className="inline-flex min-h-11 min-w-11 items-center text-accent-hover underline underline-offset-4" target="_blank">Terms</Link>
        <Link href="/privacy" className="inline-flex min-h-11 min-w-11 items-center text-accent-hover underline underline-offset-4" target="_blank">Privacy Policy</Link>
      </p>
      {/* tied to the box and announced (Dec 25): the box was focused and marked invalid, but a screen reader was never told why */}
      {termsError && !accept && <p id={`${ids.terms}-error`} role="alert" className="text-xs text-warning">Tick this box to continue.</p>}
    </div>
  );
  return (
    <div className="flex flex-col gap-2.5 md:gap-6">{/* tight on a phone: with Google on, the submit button must clear the tab bar at 375x667 (e2e-paid/launch-wt1c-auth) */}
      {noCookies && <p data-testid="cookies-off" role="status" className="rounded-input border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-text">{COOKIES_OFF}</p>}
      {error && <p id={ids.err} role="alert" className="rounded-input border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-text">{error}</p>}
      {error && refused === error && tab === "password" && (
        <p data-testid="no-password-yet" className="text-sm leading-normal text-muted">
          {NO_PASSWORD_YET}{" "}
          <button type="button" className="-my-3 inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-2"
            onClick={() => {
              // this line goes with the message, and the focus it held with it: it moves to the tab that was opened
              pick("link");
              requestAnimationFrame(() => document.getElementById(ids.tab("link"))?.focus());
            }}>Email me a sign-in link</button>
        </p>
      )}

      {/* P9: with Google on, the box gates that button too, so it sits above everything; without it, the box sits
          right before the submit button, after the fields, where people expect consent */}
      {GOOGLE && terms}

      {GOOGLE && <>
      {inApp && !googleAnyway ? (
        <div data-testid="in-app-note" className="rounded-input border border-border bg-surface px-3 py-2 text-[13px] leading-snug text-soft md:p-4 md:text-sm">
          {/* Short: it stands where a 44 px button stood, and the main button must still clear the bottom bar on a small phone (375x667),
              also on a day the site banner (app/layout.tsx, 41 px) is on: the first, taller note put the button under the bar then.
              The how-to line shows only on a taller screen. "Try Google anyway" sits in the text; its padding makes the tap area taller
              than the line without moving anything. */}
          <p>
            <strong className="font-semibold text-text">{inAppGoogleLine(inApp)}</strong> {IN_APP_WAY_OUT}{" "}
            <span className="[@media(max-height:700px)]:hidden">{IN_APP_HOW}{" "}</span>
            <button type="button" onClick={() => setGoogleAnyway(true)} className="-my-3 inline py-3 text-accent-hover underline underline-offset-4">Try Google anyway</button>
          </p>
        </div>
      ) : (
      <form id={`${ids.terms}-google`} method="post" action="/api/auth/google" onSubmit={needTerms} noValidate={ready}>{/* noValidate: our own "Tick this box" line, as before. Until the code is running
          the browser does the asking itself (Jan 2): Google tapped unticked in that time sent the form, and the page came back with
          "Tick the box…" and the email just typed gone. The box is this form's, and required for that time, so nothing is sent. */}
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="from" value={mode} />
        <button type="submit" className={`${btn} w-full min-h-11 text-[15px] md:min-h-12`}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.4-1.7 4.1-5.5 4.1-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.6 6.7 2.6 12s4.2 9.5 9.4 9.5c5.4 0 9-3.8 9-9.2 0-.6-.1-1.1-.2-1.6H12z" />
          </svg>
          Continue with Google
        </button>
      </form>
      )}

      <div className="hidden items-center gap-3 text-xs text-muted md:flex" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
      </div>
      </>}

      <div className="flex flex-col gap-2 md:gap-4">
        <div role="tablist" aria-label="Sign-in method" className="flex gap-1 border-b border-border">
          {/* what the address points at once "Email link" is tapped before the scripts (hidden: nothing to see, read out or scroll to) */}
          {!ready && <span id={EARLY_LINK} hidden className="peer/link" />}
          {TABS.map((t) => {
            const on = t.value === tab;
            // before the scripts a tab cannot switch: the one not shown is a link to its mark, dimmed once tapped, and opens when they arrive
            if (!ready && !on) return (
              <a key={t.value} id={ids.tab(t.value)} role="tab" aria-selected={false} aria-controls={ids.panel} href={`#${EARLY_LINK}`} data-testid="early-tab"
                className="-mb-px flex min-h-11 items-center whitespace-nowrap border-b-2 border-transparent px-4 text-sm text-muted hover:text-text peer-target/link:cursor-progress peer-target/link:opacity-60">
                {t.label}
              </a>
            );
            return (
              <button
                key={t.value} id={ids.tab(t.value)} ref={(el) => { tabRefs.current[t.value] = el; }}
                type="button" role="tab" aria-selected={on} aria-controls={ids.panel} tabIndex={on ? 0 : -1}
                onClick={() => pick(t.value)} onKeyDown={onTabKey}
                className={`-mb-px min-h-11 whitespace-nowrap border-b-2 px-4 text-sm ${on ? "border-accent font-medium text-text" : "border-transparent text-muted hover:text-text"}`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div id={ids.panel} role="tabpanel" aria-labelledby={ids.tab(tab)}>
          {tab === "password" ? (
            /* key (and on the other form): the two forms are different things. Without it React turned one into the other line by line,
               which a page the browser translated cannot survive (components/shell/translateGuard.ts). What was typed is kept in state. */
            <form key="password" ref={pwForm} method="post" onSubmit={withPassword} className="flex flex-col gap-1.5 md:gap-3">{/* post: never put credentials in the URL */}
              {emailField}
              <label htmlFor={ids.pw} className="mt-1 text-xs font-medium text-muted md:mt-0">Password</label>
              <div className="relative">
                <input
                  id={ids.pw} type={show ? "text" : "password"} required aria-describedby={mode === "signup" ? ids.hint : undefined} minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  // shown, it is a plain text box: an iPhone wrote its first letter as a capital and could "correct" the rest (Dec 27)
                  autoCapitalize="none" autoCorrect="off" spellCheck={false}
                  value={password} onChange={(e) => setPassword(e.target.value)} className={`${input} w-full pr-20`}
                />
                {/* "Show" tapped before this page's scripts arrived did nothing, then or later (Dec 26). It is a link to a mark in the address
                    (no page load): before the scripts it dims at once and the password shows when they arrive; after them the tap is
                    answered here and the address is left alone. One and the same control throughout, so no tap falls between two. */}
                {!ready && <span id={EARLY_SHOW} hidden className="peer/show" />}
                <a
                  role="button" aria-pressed={show} aria-label="Show password" href={`#${EARLY_SHOW}`}
                  // A tap leaves the focus where it was (Jan 2): it moved here, so the next letter typed into the password went nowhere, and
                  // a phone's keyboard closed mid-password. The keyboard's own Tab still reaches this control.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => { e.preventDefault(); setShow((v) => !v); }}
                  onKeyDown={(e) => { if (e.key === " ") { e.preventDefault(); setShow((v) => !v); } }}   // a button answers Space; a link does not by itself
                  className="absolute inset-y-0 right-0 flex min-w-16 items-center justify-center px-3 text-xs font-medium text-accent-hover peer-target/show:cursor-progress peer-target/show:opacity-60"
                >
                  {show ? "Hide" : "Show"}
                </a>
              </div>
              {/* the visible hint under the field (it was a placeholder only); signing up is where the rule matters */}
              {mode === "signup" && <p id={ids.hint} className="-mt-1 text-xs leading-4 text-muted">At least {PASSWORD_MIN} characters</p>}
              {!GOOGLE && terms}
              {ready ? (
                <button type="submit" className={`${btnPrimary} min-h-12 text-[15px]`} disabled={busy}>
                  {busy && !forgetting ? "One moment…" : mode === "signup" ? "Create account" : "Log in"}
                </button>
              ) : (
                <>
                  {/* nothing to see or scroll to: only what the address points at once the button below is tapped */}
                  <span id={EARLY_MARK} hidden className="peer" />
                  <span id={EARLY_LINK_SEND} hidden className="peer/ls" />
                  {/* "#email-link" in the styles below is EARLY_LINK, written out because the styles are read from this file as text:
                      once that tab is tapped, the button is the tab's own, by name and by what it will do (EARLY_LINK_SEND) */}
                  <a role="button" href={`#${EARLY_MARK}`} data-enter="" data-testid="early-send" className={`${btnPrimary} min-h-12 text-[15px] peer-target:opacity-70 [html:has(#email-link:target)_&]:hidden [html:has(#email-link-sending:target)_&]:hidden`}>
                    {mode === "signup" ? "Create account" : "Log in"}
                  </a>
                  {/* Hidden until that tab is tapped, by a rule stronger than the button's own "flex" (Dec 28): a plain "hidden" lost to it, so
                      both buttons showed until the page's code arrived, and then everything below jumped up 54 px. */}
                  <a role="button" href={`#${EARLY_LINK_SEND}`} data-enter="" data-testid="early-send-link" className={`${btnPrimary} min-h-12 text-[15px] peer-target/ls:opacity-70 [html:not(:has(#email-link:target)):not(:has(#email-link-sending:target))_&]:hidden`}>
                    Email me a sign-in link
                  </a>
                  <p data-testid="early-send-wait" className="hidden text-sm text-soft peer-target:block peer-target/ls:block">One moment…</p>
                  <p data-testid="early-send-late" className="late-note hidden text-sm text-text peer-target:block peer-target/ls:block">{lateNote}</p>
                </>
              )}
              {/* only where there is a password to forget: on /signup it sat under "Create account" (Dec 23) */}
              {mode === "login" && (ready ? (
                <button type="button" onClick={forgot} disabled={busy} className="min-h-11 w-fit text-sm text-accent-hover underline-offset-4 hover:underline disabled:cursor-progress disabled:opacity-60">
                  {forgetting ? FORGOT_SENDING : "Forgot password?"}
                </button>
              ) : (
                <>
                  <span id={EARLY_FORGOT} hidden className="peer/forgot" />
                  <a role="button" href={`#${EARLY_FORGOT}`} data-testid="early-forgot" className="flex min-h-11 w-fit items-center text-sm text-accent-hover underline-offset-4 hover:underline peer-target/forgot:cursor-progress peer-target/forgot:opacity-60">
                    Forgot password?
                  </a>
                  <p data-testid="early-forgot-wait" className="hidden text-sm text-soft peer-target/forgot:block">One moment…</p>
                  <p data-testid="early-forgot-late" className="late-note hidden text-sm text-text peer-target/forgot:block">{lateNote}</p>
                </>
              ))}
              {/* What "Forgot password?" answers with. The part of the page that speaks is here before the words are (Jan 1): a message that
                  arrived together with its own status box was not reliably read out, so the button seemed to do nothing. Empty, it takes
                  no room (the margin takes back the form's gap). Log in only: it is the only place that has the button. */}
              {mode === "login" && (
                <div role="status" className={note ? undefined : "-mt-1.5 md:-mt-3"}>
                  {note && <p data-testid="forgot-note" className="text-sm leading-relaxed text-soft">{note}</p>}
                </div>
              )}
              {/* the reset link is in their inbox too: the same one tap there as on "Check your email". For the address it was sent to,
                  whether or not it has an account (the note above doesn't say either). */}
              {(note === RESET_SENT || note === RESET_HELD) && resetInbox && (
                <a data-testid="open-inbox" href={resetInbox.href} target="_blank" rel="noopener noreferrer" className={`${btn} min-h-11 w-fit`}>
                  {resetInbox.label}
                </a>
              )}
            </form>
          ) : (
            <form key="link" ref={linkForm} method="post" onSubmit={sendLink} className="flex flex-col gap-1.5 md:gap-3">{/* post: never put the email in the URL */}
              {emailField}
              {!GOOGLE && terms}
              {/* `gap-1.5` on a phone, as the Password form (Dec 28): at gap-3 the Email box sat 6px lower here, and jumped when the tab changed.
                  The button and the line under it keep the 12px they had (`mt-1.5`). */}
              {/* This tab used to open only once the scripts ran. Since a failed link opens Log in on it (/login?error=link), its button
                  can be tapped before them too (Jan 1): the browser sent the form itself, the page loaded again with the email gone, and
                  no link was sent. The same as the Password form's button now: until the scripts arrive it is a link to a mark in the
                  address, which shows "One moment…"; when they arrive the form is sent once, as if tapped then. The hidden, switched-off
                  button keeps the keyboard's "Go" from sending the form by itself in that gap. */}
              {ready ? (
                <button type="submit" className={`${btnPrimary} mt-1.5 min-h-12 text-[15px] md:mt-0`} disabled={busy}>
                  {busy ? "Sending…" : "Email me a sign-in link"}
                </button>
              ) : (
                <>
                  <button type="submit" disabled hidden />
                  <span id={EARLY_LINK_SEND} hidden className="peer/ls" />
                  <a role="button" href={`#${EARLY_LINK_SEND}`} data-enter="" data-testid="early-send-link" className={`${btnPrimary} mt-1.5 min-h-12 text-[15px] peer-target/ls:opacity-70 md:mt-0`}>
                    Email me a sign-in link
                  </a>
                  <p data-testid="early-send-wait" className="hidden text-sm text-soft peer-target/ls:block">One moment…</p>
                  <p data-testid="early-send-late" className="late-note hidden text-sm text-text peer-target/ls:block">{lateNote}</p>
                </>
              )}
              <p className="mt-1.5 text-xs text-muted md:mt-0">We email you a link that signs you in. Nothing to remember.</p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
