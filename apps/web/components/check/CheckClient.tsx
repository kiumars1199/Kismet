"use client";
// /check (SPEC F1): paste a link or search by words, pick a side, edit price and stake; every number updates as you type.
// Only the first lookup calls /api/check (it counts toward Free's daily check); edits recompute here with the same
// pure function the server used (lib/check/compute.ts), so nothing waits on the network.
import { SHORT_WORDS } from "@/lib/check/copy";
import { startedText } from "@/lib/check/started-link";
import { eventLineOver } from "@/lib/format";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { usePush } from "@/components/shell/LinkPending";
import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { useEarlyText } from "@/lib/earlyText";
import { moreHits } from "@/lib/check/moreHits";
import type { CheckSearchResponse } from "@/app/api/check/search/route";
import type { CheckExamplesResponse } from "@/app/api/check/examples/route";
import { compute, ERROR_TEXT, MIN_STAKE } from "@/lib/check/compute";
import { kismetBet, kismetParlay, linkToSend, LONG_LINK, MANY_LINKS, parseLink, unreadLinkText, venueLinks } from "@/lib/check/parse-link";
import { LONG_WORDS, MAX_WORDS, searchable } from "@/lib/check/words";
import { nextCheckText } from "@/lib/check/next-check";
import type { CheckHit } from "@/lib/check/kalshi-find";
import { keepLeft, keptLeft } from "@/lib/check/left-kept";
import { KALSHI_ID_PREFIX, kalshiPct } from "@/lib/kalshiHome";
import type { CheckResponse } from "@/lib/check/response";
import { SCORE_FORMULA, SCORE_LABEL, SCORE_MEANS } from "@/lib/check/score";
import { cash } from "@/lib/format";
import { chancePct, pricePct } from "@/lib/chance";
import { effectivePrice, fillText, numberChars, typedNumber } from "@/lib/check/price";
import { INTL_ONLY, US_OTHER_SIDE, US_SMALL_PRINT, stars } from "@/lib/card";
import { paysAfterFee } from "@/lib/check/pays";
import { kalshiMultText } from "@/lib/mult";
import { gapPts, NOT_A_PICK } from "@/lib/betFigures";
import { chanceLineText } from "@/lib/chance-line";
import dynamic from "next/dynamic";
// Needed only once a bet has been checked, and it brings the saved-bets code with it: loaded once the page is up and idle, not in the code a phone must read before the search box works (Jan 2).
const loadLogBet = () => import("@/components/journal/LogBetButton");
// If that code cannot be fetched (the connection dropped, or the site was updated under an open tab) the button is left out: without
// this the failure took the whole page down with it, where the button used to be unable to fail (review).
const LogBetButton = dynamic<ComponentProps<typeof import("@/components/journal/LogBetButton").LogBetButton>>(() => loadLogBet().then((m) => m.LogBetButton, () => () => null), { ssr: false, loading: () => <div aria-hidden className="min-h-11 [[data-tier=free]_&]:hidden" /> });   // its place is held the way its own "not known yet" slot holds it: not at all on Free, where it shows nothing
import type { BiggerResponse } from "@/app/api/check/bigger/route";
// Inside the links to Pricing and Sign up (Dec 27): on a slow connection a tap showed nothing until the page had loaded. With this the
// page's shape is up 150 ms after the tap; a page that is already there never shows it.
import { LinkPending } from "@/components/shell/LinkPending";
import { useMe, type MeResponse } from "@/lib/me";
import { HowToBet } from "./HowToBet";
import { fetchTwice } from "@/lib/ask";
import { fetchEnds } from "@/lib/fetchEnds";

const openHref = (h: CheckHit) => `/m/${encodeURIComponent(h.id)}?side=${h.side_index}`;
type Found = { kind: "ok"; data: CheckResponse } | { kind: "limit"; ask?: CheckAsk } | { kind: "missing"; text?: string } | { kind: "error"; text: string; anyDay?: string; again?: CheckAsk; pasted?: boolean; nth?: number } | null;
/** What one lookup asks for. Kept with a lookup that never got an answer, so "Try again" can ask the same thing. */
type CheckAsk = { m?: string; link?: string; side?: 0 | 1 };
const pts = (e: number) => { const v = Math.round(e * 100); return `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v)} ${Math.abs(v) === 1 ? "point" : "points"}`; };

/** Said after "We don't rate this bet" when the tiles beside it show our chance above the price: by the whole percents the tiles print
 *  (70.4% over 69.6% is "70%" and "70%": nothing to explain). Never for a bet whose chance IS the price (`honest`: no chance of ours
 *  is shown), and only for the side that was checked (`asked`): the other side of a bet we rate is unrated for another reason, that
 *  the checks were run for the side asked (review, Jan 2). A description of our checks, not advice. */
export const GAP_NOT_ENOUGH = " Our chance is above the price, but a gap alone isn't enough: a bet has to pass every check we run.";
export const gapNotEnough = (chance: number | null, price: number | null, honest: boolean, asked: boolean): string =>
  !honest && asked && chance !== null && price !== null && Math.round(chance * 100) > Math.round(price * 100) ? GAP_NOT_ENOUGH : "";

/** The "Pays" tile of one checked bet. Just above 1 (a bet near 100%) it read "1.00x" beside "A $10 bet brings back $10.03" (Jan 2):
 *  never "1.00x" for a payout above 1, on any venue. Cut, not rounded up. The parlay checker keeps its own text (lib/check/pays). */
export const paysTile = (x: number, id: string): string => { const t = paysAfterFee(x, id); return x > 1 && t === "1.00x" ? kalshiMultText(x) : t; };   // by the text, not a limit: 1.005 prints as "1.00x" too

/** A gap of under one point, in words, with the decimal the Gap tile shows: 0.006 -> "0.6 points". */
export const gapWords = (gap: number): string => { const n = Math.round(Math.abs(gap) * 1000) / 10; return `${n} ${n === 1 ? "point" : "points"}`; };

/** No answer came back at all: the phone's connection, nearly always. */
export const NO_CONNECTION = "Couldn't reach Kismet. Check your connection and try again.";
/** A search that failed. With the connection down it said "Search is unavailable right now", which blames the site and names nothing to do
 *  (Dec 24), while a pasted link said to check the connection. fetch() throws a TypeError when no answer arrives; anything else is ours. */
export const searchFailedText = (e: unknown): string => (e instanceof TypeError ? NO_CONNECTION : "Search is unavailable right now. Try again in a moment.");

/** Audit, Dec 12: a refused request said "Something went wrong" / "Search is unavailable". Say what to do instead.
 *  401: the session ended; 403: the bot check or the origin check refused this browser (a reload gets a fresh check). */
/** 429 has two senders (Jan 1). The day's free check being used says so in its body and carries no wait. The shared rate limit
 *  (lib/abuse: taps too fast, or many people behind one mobile address) names a wait in Retry-After. That one was read as the daily
 *  limit too: a Pro member got the "you've used today's free check" card, and a Free visitor was marked as having none left. */
export const tooFast = (r: { status: number; headers: { get(name: string): string | null } }) => r.status === 429 && r.headers.get("retry-after") !== null;
export const TOO_FAST = "Too many tries in a short time. Wait a minute, then try again.";

export function refusedText(status: number): string | null {
  if (status === 401) return "Your sign-in ended. Log in again to check this bet.";
  if (status === 403) return "Your browser didn't pass our automated-traffic check. Reload the page and try again.";
  return null;
}

/** Check tapped with an empty box. */
/** Words that found nothing. "Bets", like the rest of the page ("markets" is our word, not a bettor's: Dec 24), and what to type instead. */
/** Under the limit card's "See plans": the same words as under a plan card's "Start trial" (components/pricing/Plans TRIAL_NOTE; a test holds them equal). */
/** The limit card for a signed-out visitor: what happened, and the free way on. */
export const LIMIT_SIGNED_OUT = "Today's free check on this connection has been used. Sign up free to get your own check every day.";
export const LIMIT_TRIAL_NOTE_OUT = "On Pro or Premium, your first 7 days are free. Cancel anytime.";
export const LIMIT_TRIAL_NOTE = "Your first 7 days are free. Cancel anytime.";   // signed in, trial not used (trialOpen): known, so not the visitor's "New here?" (Jan 2)
/** Who can still start a trial, as far as the browser knows (Plans' trialOffered; checkout decides again): a visitor or a Free account that has not had one. */
export const trialOpen = (me: Pick<MeResponse, "user" | "tier" | "trialed" | "demo" | "billing"> | null): boolean =>
  !!me && !me.demo && me.billing && me.tier === "free" && !(me.user && me.trialed);
/** "nfl tonight" with no game tonight. The same words without the day are one tap away, under it. */
export const NO_DAY_TEXT = "No open bets for that day.";
export const anyDayLabel = (words: string) => `Search "${words}" for any day`;
/** Under a Kalshi row, for a visitor who is signed out. */
export const KALSHI_ROW_SIGNUP = "Opens after a free sign-up";
export const NO_MATCH_TEXT = "No open bets match those words. Try a team or a topic.";
/** Under a signed-out visitor's result (Dec 24): they have just seen what Kismet does, and the only way on was the small "Sign up" in the
 *  header. The front page's own button and line (components/landing/Landing.tsx CTA_TEXT, NO_RISK; kept equal by test/check-signup-card.test.tsx:
 *  importing that file here would put the landing in this page's JS). */
export const SIGNUP_CARD = { title: "Today's bets most likely to win", body: "Kismet lists them every day, each with its chance and what $10 pays.", cta: "See today's bets, free", note: "Free. No card needed." } as const;
/** The stake a result opens with. It was $100 ("A $100 bet brings back $124"); every card and the front page say what $10 pays (Dec 24). */
export const DEFAULT_STAKE = 10;
export const EXAMPLES_LABEL = "Try:";
export const EMPTY_TEXT = "Type a team or topic, or paste a Kalshi or Polymarket link.";
/** The address parameter that holds the searched words: /check?find=lakers. */
export const FIND = "find";
/** Where "Sign up free" on the limit card comes back to: the bet that was asked for. Not the address: a pasted link that meets the limit
 *  leaves the address as it was, so the new account came back to the bet it had already seen (and spent its own check on it), or to
 *  an empty page with the link gone. A pasted link goes back into the box (/check?find=…), which looks it up on arrival. */
export const limitNext = (ask: { m?: string; link?: string; side?: 0 | 1 } | undefined, search: string): string =>
  ask?.m ? `/check?m=${encodeURIComponent(ask.m)}&side=${ask.side ?? 0}`
  : ask?.link ? linkNext(ask.link)
  : `/check${search ? `?${search}` : ""}`;
/** Sign-up by email keeps a `next` of up to 512 characters and drops a longer one without a word (the account then opens on Today, the
 *  bet gone). A shared link's tail ("?tid=…") can be most of its length and names nothing: only the address is carried. */
const NEXT_ROOM = 512;
function linkNext(link: string): string {
  const bare = link.replace(/[?#].*$/, "");
  const to = `/check?${new URLSearchParams({ find: parseLink(bare) ? bare : link })}`;
  return to.length <= NEXT_ROOM ? to : "/check";
}
/** What a screen reader hears when rows arrive. */
/** Above the rows a search found. On screen too (Dec 28, five-second review): it was read out only, and a first-time visitor saw a list
 *  under a big "Check" button with nothing saying the rows are what to tap. It stands in the status row, which keeps its height. */
/** `oneCheck`: on Free with today's check not yet used, and two or more of the bets found would use it (Jan 2). The list said "Tap one
 *  to check it"; a visitor tapped one to look, went Back, tapped the one they meant and met "You've used today's free check." Said
 *  before the tap, in words that stay true when Kalshi bets are in the list (those open their own page, and use no check), and when
 *  today's check has gone without this page knowing (review: used in another tab, on another device, on a parlay, or by someone else on
 *  the same connection when signed out). It states the plan, and promises nothing about today. */
// locked (Jan 2): signed out, every row found is one that opens only after a sign-up (each says so), and the line above them still said
// "Tap it to check it." The tap goes to the sign-up page, so the line says that.
export const foundText = (n: number, oneCheck = false, locked = false) => (locked ? (n === 1 ? "1 bet found. It opens after a free sign-up." : `${n} bets found. They open after a free sign-up.`)
  : n === 1 ? "1 bet found. Tap it to check it."
  : oneCheck ? `${n} bets found. Free checks one bet a day.` : `${n} bets found. Tap one to check it.`);
/** How long after the last letter the rows are asked for. Long enough that a word typed at speed asks once. */
export const TYPING_WAIT_MS = 250;
/** Read out by a screen reader when the answer arrives. */
export const ANSWER_READY = "The result is below.";
export const ANSWER_LIMIT = "You've used today's free check. Details are below.";
/** Under "Want a bigger payout?" when Free's check for today is the result on screen. */
export const BIGGER_USED = "Today's free check is the one above.";
/** The verdict's second sentence when our chance and the price round to the same point. */
export const GAP_NONE = "Our chance and the price are less than a point apart.";

/** The words (or link) of /check?find=…, as the box takes them: words are cut to what the search takes; a link is kept whole. */
const openedWords = (find: string): string => {
  const raw = find.trim().slice(0, 2_000);
  return parseLink(raw) || unreadLinkText(raw) ? raw : raw.slice(0, MAX_WORDS);
};

export function CheckClient({ limitedNow = false, limitedOut = false, noSession = false, openedFind = "" }: { limitedNow?: boolean; limitedOut?: boolean;
  /** the request carried no session cookie and sign-in is on: signed out, known before /api/me answers */ noSession?: boolean;
  /** /check?find=… as the server read it (app/check/page.tsx), so the words are in the first HTML */ openedFind?: string } = {}) {
  const sp = useSearchParams();
  const { push, opening } = usePush();
  // Check tapped before the code had started, on a slow phone (Jan 2): the form itself opened /check?find=lakers, and that page came
  // with an empty box and nothing under it for 7 s, until its code started. It looked as if the words had been thrown away. The words
  // are in the box and "Looking it up…" is under it from the first HTML; the lookup itself still starts with the code, as before.
  const [text, setText] = useState(() => openedWords(openedFind));
  const [awaitingOpened, setAwaitingOpened] = useState(() => openedWords(openedFind) !== "");
  const early = useRef<HTMLInputElement>(null);
  useEarlyText(early, setText);
  const [busy, setBusy] = useState(false);
  const [deepPending, setDeepPending] = useState(true);   // the address's own bet has not answered yet (see `awaited`)
  const [found, setFound] = useState<Found>(limitedNow ? { kind: "limit" } : null);   // T-wt2i: the server page read the day's limit state (no check consumed); /api/check still answers and replaces this if it disagrees
  const [hits, setHits] = useState<CheckSearchResponse["markets"]>([]);
  const picked = useRef(false);   // a search row was just chosen: its answer takes the focus the row had
  const toHits = useRef(false);   // a search just gave up the focus: the first row found takes it
  const [side, setSide] = useState<0 | 1>(0);
  const [priceText, setPriceText] = useState("");
  const [filled, setFilled] = useState<number | null>(null);   // the exact market price the field was filled with (T-wt3i): the numbers use it while the text is unchanged
  const fill = (ask: number) => { setFilled(ask); setPriceText(fillText(ask)); };
  const [stakeText, setStakeText] = useState(String(DEFAULT_STAKE));
  const started = useRef("");
  const goingTo = useRef("");   // the address of the row just tapped, until its lookup ends: a second tap on it is a double tap
  useEffect(() => { if (!busy) goingTo.current = ""; }, [busy]);
  // …fetched as soon as the page is up and idle, so it is here well before a first result can be.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1));
    idle(() => { void loadLogBet().catch(() => {}); });
  }, []);
  const lastHits = useRef<CheckSearchResponse["markets"]>([]);   // the rows a result was opened from, for Back
  const asked = useRef(0);       // the newest search or check: an answer to an older one is dropped
  const searched = useRef("");   // the words the rows on screen (or on their way) are for
  const me = useMe();
  // Until the browser knows who is asking, the server's word for it (`limitedOut`, sent with a limit card that is in the first HTML).
  const signedOutHere = me ? !!me.auth && !me.user && !me.demo : limitedOut;   // known signed out (not "not known yet": the card must not change its button under a thumb twice)
  const [left, setLeft] = useState<number | null>(null);   // Free checks left today, from the last answer (X-Checks-Left)
  const [bigger, setBigger] = useState<BiggerResponse["bigger"]>(null);
  const freeKnown = !!me && me.tier === "free";
  // what the last check today said, for the page opened again (lib/check/left-kept.ts); an answer since then counts instead
  const uid = me?.user?.id ?? null;
  const who = useRef(uid);
  who.current = uid;
  // The count is kept for one person (an account, or signed out). An answer can land before this page knows who is signed in (a link
  // straight to a bet checks on arrival): it was then kept as "signed out" for someone with an account, lost on their next visit and
  // shown to whoever used the browser signed out. Held until it is known whose it is.
  const known = useRef(!!me);
  known.current = !!me;
  const owed = useRef<{ n: number | null } | null>(null);
  useEffect(() => {
    if (!me || !owed.current) return;
    keepLeft(owed.current.n, uid);
    owed.current = null;
  }, [me, uid]);
  useEffect(() => {
    if (!freeKnown) return;
    const kept = keptLeft(uid);
    if (kept !== null) setLeft((now) => now ?? kept);
  }, [freeKnown, uid]);

  /** Fills the result; gives back the one bet a Kalshi link names, to open. */
  async function run(body: CheckAsk, pasted = false): Promise<CheckHit | void> {
    const mine = ++asked.current;   // a search still on its way must not put its rows over this answer
    // nor may an older bet's answer (Dec 28): on a weak signal, a bet tapped, Back, another tapped, and the first one's numbers landed over the second's
    const old = () => mine !== asked.current;
    setBusy(true); setHits([]);
    // a bet asked for by its id, from anywhere (the address, "Try again", a row tapped for the bet the address already names):
    // its answer is owed its room on a bet's address. Set here, not only where the address is read, or those two had no placeholder.
    if (body.m) setDeepPending(true);
    try {
      const r = await fetchEnds("/api/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, stake: DEFAULT_STAKE }) });
      // An answer whose body is never read stays open in the browser (seen Dec 24: the daily-limit answer held its request for as long as the
      // page lived). These don't need the body: let it go. A pasted link's 404 does: it says when the game has started.
      if ((!r.ok && !(r.status === 404 && body.link)) || old()) void r.body?.cancel().catch(() => undefined);
      if (old()) {
        // The person moved on before this answer came (Back while "Looking it up…"), but the check was still used (Dec 28, interruption
        // review): the page went on saying "1 check a day" and the next bet tapped met the limit unannounced. How many are left is about
        // the person, not this answer, so it is still taken. Only ever downwards: an older answer must not raise a newer one's count.
        const n = r.status === 429 ? (tooFast(r) ? null : 0) : r.ok && r.headers.get("x-checks-left") !== null ? Number(r.headers.get("x-checks-left")) : null;
        if (n !== null && Number.isFinite(n)) {
          setLeft((now) => (now === null ? n : Math.min(now, n)));
          const kept = known.current ? keptLeft(who.current) : owed.current?.n ?? null;
          if (kept === null || n < kept) { if (known.current) keepLeft(n, who.current); else owed.current = { n }; }
        }
        return;
      }
      if (tooFast(r)) return setFound({ kind: "error", text: TOO_FAST, again: body.m ? body : undefined, pasted, nth: mine });   // with "Try again", as when the connection fails
      if (r.status === 429) { setLeft(0); if (known.current) keepLeft(0, who.current); else owed.current = { n: 0 }; return setFound({ kind: "limit", ask: body }); }
      if (r.status === 404) {
        const text = body.link ? await startedText(r) : undefined;
        return old() ? undefined : setFound({ kind: "missing", text });
      }
      // with "Try again" for a bet opened by its address (Jan 1): the message said to try again and there was nothing to tap, the
      // rows it was picked from were gone, and Check with the empty box only asked for a team
      if (!r.ok) return setFound({ kind: "error", text: refusedText(r.status) ?? "Something went wrong. Try again in a moment.", ...(r.status >= 500 && body.m ? { again: body, pasted, nth: mine } : {}) });
      const data = (await r.json()) as CheckResponse | { hits: CheckHit[] };
      if (old()) return;
      if ("hits" in data) {   // a Kalshi link: its bet's own page, or the event's bets to pick from
        setFound(null);
        if (data.hits.length === 1) return data.hits[0];
        return setHits(data.hits);
      }
      const hdr = r.headers.get("x-checks-left");
      setLeft(hdr === null ? null : Number(hdr)); const n = hdr === null ? null : Number(hdr); if (known.current) keepLeft(n, who.current); else owed.current = { n };
      setFound({ kind: "ok", data });
      setSide(data.side);
      setFilled(data.result.price); setPriceText(fillText(data.result.price));
      // A result from a pasted link had no address of its own (Dec 27): the page stayed at /check, so a refresh, or the phone reloading the
      // tab after a look at the betting app, came back to an empty page. It takes the address a result opened from search has; opening that
      // again is the same bet and side, which is free on every plan (lib/check/limit.ts). Replaced, not pushed: Back leaves as before.
      // Not for a Kalshi link matched to this bet: its answer carries Kalshi's own prices, which the address alone would not bring back.
      // An address that names a bet already always moves on to this one: it kept the bet before, so a refresh showed that one instead.
      // `pasted`: the same for a link to a bet on Kismet, which is asked for by its id (Jan 1): it was shown under the address of the bet
      // before it, or under plain /check, so a refresh brought back the other bet or an empty page.
      if ((body.link || pasted) && window.location.pathname === "/check" && (!data.kalshi || new URLSearchParams(window.location.search).get("m"))) {
        started.current = `${data.market.id}|${data.side}`;   // already on screen: its address is not a new check
        window.history.replaceState(null, "", `/check?m=${encodeURIComponent(data.market.id)}&side=${data.side}`);
      }
    } catch {
      // `again`: only for a bet named by its id. A pasted link's answer is finished by whoever asked (a Kalshi link opens its bet's page),
      // and "Check" is still there with the link in the box.
      if (!old()) setFound({ kind: "error", text: NO_CONNECTION, again: body.m ? body : undefined, pasted, nth: mine });
    } finally { if (!old()) { setBusy(false); setDeepPending(false); } }
  }

  // /check?m=<id>&side=<0|1> (the "Check" link on a bet card)
  useEffect(() => {
    const m = sp.get("m");
    const key = `${m}|${sp.get("side")}`;
    // Back from a result that was opened from the search rows (Dec 24): the rows come back, with the words still in the box. Before, a tap
    // on a row replaced the page's address, so Back left Check a bet altogether and a wrong tap meant finding the page and searching again.
    if (!m && started.current && lastHits.current.length) {
      started.current = ""; asked.current++; setBusy(false);   // left before its answer came: that answer is not for this page any more
      toHits.current = false; setFound(null); setHits(lastHits.current); return;
    }
    // The same Back after a refresh of the result (Dec 27): the rows are no longer in memory, so nothing happened. The address said
    // /check?find=nfl while the old result stayed on screen over an empty box. The result goes, and the words in the address are
    // answered as when the page opens with them (below), which brings the rows back.
    if (!m && started.current) {
      started.current = ""; asked.current++; setBusy(false);
      setFound(null);
      const q = (sp.get(FIND) ?? "").trim().slice(0, MAX_WORDS);
      if (q) { setText(q); setOpenedWith(q); }
      return;
    }
    if (!m || started.current === key) return;
    started.current = key;
    setDeepPending(true);
    void run({ m, side: sp.get("side") === "1" ? 1 : 0 });
  }, [sp]);

  /** The other side of the bet on screen. The address follows it (Dec 27): it kept naming the side the page opened with, so pulling down to
   *  refresh on "No" brought back "Yes", and a copied address opened the wrong side. Replaced, not pushed: Back still leaves the bet.
   *  Only where checks are unlimited. Free's one check a day is counted per side (lib/check/limit.ts: the same side again is free, the other
   *  is the next check), so on Free the address keeps the side that was checked and a refresh shows the result again, not the limit. */
  function showSide(index: 0 | 1) {
    setSide(index);
    if (left !== null || freeKnown) return;
    if (typeof window === "undefined" || window.location.pathname !== "/check") return;
    const now = new URLSearchParams(window.location.search);
    const m = now.get("m");
    if (!m || now.get("side") === String(index)) return;   // a bet opened from a pasted link has no address of its own: left as it is
    now.set("side", String(index));
    started.current = `${m}|${index}`;   // this bet is already on screen: its address changing is not a new check
    window.history.replaceState(null, "", `/check?${now}`);   // null, as the result rows push it: the router keeps its own state and reads the new address
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // On a phone the keyboard's own Search key left the keyboard up, over the answer (Jan 1): the page can't tell, since the screen's
    // height does not change for it. The keyboard goes, as it does after a search on Today. A mouse or a real keyboard keeps its place.
    await check(text.trim(), true);
  }
  /** What a press on Check does with these words. */
  async function check(q: string, typed = false) {
    // Only when the answer is being fetched: a note about the words themselves (one letter, two links) is fixed with the keyboard.
    // The focus given up here is handed on (Jan 1, accessibility read): a phone with a keyboard attached, or a screen reader, was left
    // at the top of the page with the rows found somewhere below. The first row takes it (the effect further down).
    const keyboardAway = () => { if (typed && window.matchMedia?.("(pointer: coarse)").matches) { (document.activeElement as HTMLElement | null)?.blur?.(); toHits.current = true; } };
    // With a result on screen and the box emptied, Check took the result away for "Type a team or topic…", and only a refresh brought it
    // back (Dec 27). The result stays; the box takes the cursor, which is the answer to "nothing typed".
    if (!q && (found?.kind === "ok" || found?.kind === "limit")) return void document.getElementById("check-q")?.focus();
    if (!q) { setHits([]); return setFound({ kind: "error", text: EMPTY_TEXT }); }   // a tap on Check with nothing typed did nothing at all
    const own = kismetBet(q);   // a link to a bet on Kismet, as the Share button copies it
    if (own) return own.m.startsWith(KALSHI_ID_PREFIX) ? push(`/m/${encodeURIComponent(own.m)}?side=${own.side}`) : void (await run(own, true));
    const parlay = kismetParlay(q);   // a shared parlay: the Parlay checker opens it
    if (parlay) return push(`/check/combo?${new URLSearchParams({ legs: parlay })}`);
    if (venueLinks(q).length > 1) { asked.current++; setHits([]); return setFound({ kind: "error", text: MANY_LINKS }); }
    if (parseLink(q)) {
      const link = linkToSend(q);   // without a long tail of tracking; null: the address itself is longer than the route takes
      if (!link) { setHits([]); return setFound({ kind: "error", text: LONG_LINK }); }
      const from = window.location.pathname;
      keyboardAway();
      const one = await run({ link });
      if (one && window.location.pathname === from) push(openHref(one));   // not once another page was opened: it pulled the person back here seconds later (Dec 28)
      return;
    }
    const unread = unreadLinkText(q);
    if (unread) { setHits([]); return setFound({ kind: "error", text: unread }); }
    // nothing to look for, or more than the search takes: say so here (the route would refuse both, and its refusal read "at least 2 letters")
    const cant = q.length > MAX_WORDS ? LONG_WORDS : searchable(q) ? null : SHORT_WORDS;
    if (cant) { setHits([]); return setFound({ kind: "error", text: cant }); }
    keyboardAway();
    await search(q);
  }

  async function search(q: string) {
    const mine = ++asked.current;
    searched.current = q;
    setBusy(true); setFound(null); setDeepPending(false);
    try {
      const r = await fetchEnds(`/api/check/search?${new URLSearchParams({ q, kalshi: "1" })}`);
      if (!r.ok) void r.body?.cancel().catch(() => undefined);   // not read below: let it go (see run())
      if (mine !== asked.current) return;   // newer words were typed, or a bet was opened
      if (r.status === 400) { setHits([]); return setFound({ kind: "error", text: SHORT_WORDS }); }   // the rows of the search before are not this one's
      // 429 here is the shared "too fast" limit (search-as-you-type on a shared mobile address reaches it): it read "Search is unavailable
      // right now", as if the site were down (Jan 1)
      if (!r.ok) { const t = r.status === 429 ? TOO_FAST : refusedText(r.status); if (t) { setHits([]); return setFound({ kind: "error", text: t }); } throw new Error(String(r.status)); }
      const { markets: list, any_day } = (await r.json()) as CheckSearchResponse;
      if (mine !== asked.current) return;
      setHits(list);
      if (list.length) remember(q);
      if (!list.length) setFound(any_day ? { kind: "error", text: NO_DAY_TEXT, anyDay: any_day } : { kind: "error", text: NO_MATCH_TEXT });
    } catch (e) { if (mine === asked.current) { setHits([]); setFound({ kind: "error", text: searchFailedText(e) }); } }   // the rows still listed were the words before these (Jan 1)
    finally { if (mine === asked.current) setBusy(false); }
  }

  // The words searched for are kept in the address (/check?find=lakers). A signed-out visitor who tapped a Kalshi row was sent to sign up,
  // and Back returned to an empty page: the words and the rows were gone (Dec 24). Now Back, or a refresh, finds them again. Not "q":
  // the header's search box reads that one. A page with a bet open (?m=) keeps its own address.
  const remember = (q: string) => {
    if (typeof window === "undefined" || window.location.pathname !== "/check") return;
    const now = new URLSearchParams(window.location.search);
    if (now.get("m") || (now.get(FIND) ?? "") === q) return;
    window.history.replaceState(null, "", q ? `/check?${new URLSearchParams({ [FIND]: q })}` : "/check");
  };
  useEffect(() => {
    const now = new URLSearchParams(window.location.search);
    const q = openedWords(now.get(FIND) ?? "");
    // The address wins over the words the page was sent with (review, Jan 2). Back onto this page brings its first HTML's words back
    // ("lakers") though the address has since moved on ("celtics", or nothing once a link was checked): the box showed the old words
    // and searched them again. Only words typed before the code started are kept over the address, as before.
    const sent = openedWords(openedFind);
    if (!q || now.get("m")) { setAwaitingOpened(false); if (sent) setText((t) => (t === sent ? "" : t)); return; }
    setText((t) => (t && t !== sent ? t : q));
    // Check pressed before the code had started: the form itself opened /check?find=… (Dec 27). The page then only searched as if the
    // words were being typed, which is quiet and leaves links to Check: a pasted link sat in the box with nothing under it, and words that
    // match nothing, or one letter, said nothing either. The address is answered as the press it was. (Back or a refresh onto words
    // that had rows gets the same rows.) Asked for in the next pass, below: in this one the box is still empty, which the typing search
    // reads as "cleared" and drops the answer.
    setOpenedWith(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the address and the words the page opened with
  }, []);
  const [openedWith, setOpenedWith] = useState<string | null>(null);
  useEffect(() => {
    if (openedWith === null) return;
    setOpenedWith(null);
    setAwaitingOpened(false);   // from here the lookup says for itself that it is running
    // a link is not kept in the address (words are): a refresh would check it again, and each check counts toward Free's one a day
    if (parseLink(openedWith)) window.history.replaceState(null, "", "/check");
    void check(openedWith);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the address the page opened with
  }, [openedWith]);

  // Results while typing (Dec 24), as the parlay checker beside it already does: the rows waited for a tap on Check. Only for words: a
  // link is checked with Check, which counts toward Free's daily check. And only while no answer is on screen: a stray letter must not
  // take away the result someone is reading. Quiet: no "Looking it up…", no "No bets match" halfway through a word; Check still says those.
  const words = text.trim();
  const showing = found?.kind === "ok" || found?.kind === "limit";
  useEffect(() => {
    // busy: Check asked for something and its answer is on the way. Asking again made that answer "older", so nothing ended the wait: Check stayed off
    // and "Looking it up…" stayed on. When it lands, this runs again for the words in the box.
    if (showing || busy || words === searched.current) return;
    // a link that names no bet ("kalshi.com", finished a letter at a time): the rows found on the way ("kalshi.co") were for other words
    if (unreadLinkText(words) && searched.current) { searched.current = ""; asked.current++; setHits([]); remember(""); }
    if (words.length > MAX_WORDS || parseLink(words) || kismetBet(words) || kismetParlay(words) || unreadLinkText(words) || venueLinks(words).length > 1) return;   // Check's to answer
    // cleared, or down to one letter: the rows were for other words, so they go
    if (!searchable(words)) { if (searched.current) { searched.current = ""; asked.current++; setHits([]); remember(""); } return; }
    const t = setTimeout(() => {
      if (words === searched.current) return;   // Check, or an example, already asked for these words
      const mine = ++asked.current;
      searched.current = words;
      fetchEnds(`/api/check/search?${new URLSearchParams({ q: words, kalshi: "1" })}`)
        .then(async (r) => {
          if (!r.ok) { void r.body?.cancel().catch(() => undefined); if (mine === asked.current) searched.current = ""; return; }
          const list = ((await r.json()) as CheckSearchResponse).markets;
          if (mine === asked.current) { setHits(list); if (list.length) remember(words); }
        })
        .catch(() => { if (mine === asked.current) searched.current = ""; });   // offline or refused: nothing to show, and Check will say why
    }, TYPING_WAIT_MS);
    return () => clearTimeout(t);
  }, [words, showing, busy]);

  // the empty page's one-tap searches: asked for once, after the page is up, and only when nothing was linked to
  const [examples, setExamples] = useState<string[]>([]);
  const deepLinked = !!sp.get("m");
  useEffect(() => {
    if (deepLinked || limitedNow) return;
    let live = true;
    fetchTwice("/api/check/examples").then((r) => (r.ok ? (r.json() as Promise<CheckExamplesResponse>) : null)).then((j) => { if (live && j?.words?.length) setExamples(j.words.slice(0, 3)); }).catch(() => { /* no chips: the box still works */ });
    return () => { live = false; };
  }, [deepLinked, limitedNow]);
  const blank = !deepLinked && !found && hits.length === 0;
  const exampleChips = examples.length > 0 && <>
    <span className="text-[13px] text-muted">{EXAMPLES_LABEL}</span>
    {examples.map((w) => (
      <button key={w} type="button" disabled={busy} onClick={() => { setText(w); toHits.current = true; /* this button is gone once there are rows */ void search(w); }}
        className="min-h-11 rounded-full border border-border bg-surface px-4 text-sm font-semibold text-text hover:border-accent-border disabled:opacity-60">{w}</button>
    ))}
  </>;

  const limited = found?.kind === "limit";
  const [nextCheck, setNextCheck] = useState("");
  useEffect(() => { if (limited) setNextCheck(nextCheckText(Date.now())); }, [limited]);

  const data = found?.kind === "ok" ? found.data : null;
  // The answer comes into view (Dec 27). On a small phone (320 to 375 px wide) the result, the daily-limit card and "we couldn't find it"
  // all start below the screen's bottom edge or under the tab bar: a row was tapped and nothing seemed to happen. When less than
  // 220 px of the answer would show, the page moves it to the top. A taller phone already shows it, and nothing moves there.
  // Rows found for a search that gave up the focus (the box on a phone, or an example that is gone once there are rows): the first row
  // takes it. Only when focus is nowhere, so someone already typing the next words keeps their place. No keyboard opens for a button.
  // It is for that search's own rows only (review, Jan 1): a search that found nothing left the mark standing, and rows that came
  // back later by another way (Back from a result) took the focus unasked. Once the search is over, the mark is spent either way.
  useEffect(() => {
    if (!toHits.current || busy) return;
    toHits.current = false;
    if (hits.length === 0) return;
    if (!document.activeElement || document.activeElement === document.body) document.querySelector<HTMLElement>("[data-check-hit]")?.focus({ preventScroll: true });
  }, [hits, busy]);
  const answerFor = found?.kind === "ok" ? `ok:${found.data.market.id}` : found?.kind === "limit" || found?.kind === "missing" ? found.kind : "";
  useEffect(() => {
    if (!answerFor) return;
    const el = document.querySelector<HTMLElement>("[data-check-answer]");
    if (!el) return;
    // The answer to a row someone picked takes the focus that row had (Dec 28, accessibility review). The row is gone once the answer is
    // up, so focus fell back to the top of the page: with a keyboard or a screen reader the way to the result led through the header,
    // the box, Check and the Pro link again. Only after a pick, and only when focus is nowhere: a page opened on a result leaves it alone.
    if (picked.current) {
      picked.current = false;
      if (!document.activeElement || document.activeElement === document.body) el.focus({ preventScroll: true });
    }
    const TAB_BAR = 82;   // the phone's bottom bar lies over the page's last 82 px
    if (window.innerHeight - TAB_BAR - el.getBoundingClientRect().top >= 220) return;
    el.scrollIntoView({ block: "start" });
  }, [answerFor]);
  const biggerFor = data ? `${data.market.id}:${side}` : null;
  useEffect(() => {
    setBigger(null);
    if (!biggerFor) return;
    const [m, sd] = biggerFor.split(":");
    let live = true;
    fetchTwice(`/api/check/bigger?${new URLSearchParams({ m: m!, side: sd! })}`).then((r) => (r.ok ? (r.json() as Promise<BiggerResponse>) : null)).then((j) => { if (live && j) setBigger(j.bigger); }).catch(() => {});
    return () => { live = false; };
  }, [biggerFor]);
  const deepLink = !!sp.get("m");
  const loading = busy || (deepLink && found === null);
  // The placeholder stands for the answer to the address's own bet (/check?m=…) until it comes, so nothing jumps. It was drawn
  // whenever that address had no answer on screen (Jan 1): words searched from a result's page left it pulsing, 1000 px tall, under
  // the rows for good. It is owed only until that lookup ends or the person starts something else.
  const awaited = deepLink && deepPending;
  const cur = data?.sides.find((s) => s.index === side) ?? null;
  const { price, fromMarket } = effectivePrice(priceText, filled);
  const stake = typedNumber(stakeText);
  // A stake that can't be used (the box emptied on the way to another amount, 0, more than the limit) blanked the whole card (Jan 1):
  // the price and payout tiles went to "—" and the verdict left, so the card shrank and the boxes moved under the thumb. None of those
  // depend on the stake. They stay; only the "brings back" line waits for an amount, and the line under the boxes says why.
  const { r, stakeBad } = useMemo(() => {
    if (!cur) return { r: null, stakeBad: false };
    const p = Number.isNaN(price) ? 0 : price;
    const full = compute(cur.base, p, Number.isNaN(stake) ? 0 : stake, fromMarket);
    if (full.error !== "stake_range") return { r: full, stakeBad: false };
    return { r: { ...compute(cur.base, p, MIN_STAKE, fromMarket), stake: full.stake, payout: null, profit: null }, stakeBad: true };
  }, [cur, price, stake, fromMarket]);

  // Verdict from the same value rating the cards use (lib/card.ts stars): no value after fees = Overpriced.
  // Gate 2: rated only at the price the card shows (the US quote on a US card) and only for a bet on today's Best bets there.
  // Anything else gets our chance and the price, no edge, score or return: the same answer the bet's card gives.
  const buyable = cur?.base.buyable !== false;
  const rated = !!cur && buyable && side === data?.side && !!data?.has_edge;
  const onUs = !!data?.market.links.some((l) => l.venue === "polymarket-us");   // it sells both sides there; our US price is for one of them
  const verdict = useMemo(() => {
    if (!r || !cur || r.error || r.chance === null || r.multiplier === null) return null;
    if (!buyable) return { label: "NOT RATED", good: false, line: "No Polymarket US price right now, so there is nothing to buy at the listed price. We don't rate it." };
    // Jan 2: "NOT RATED" beside "Our chance 78% · Price 70%" read as a bargain we refused to rate, with no reason. Said plainly: a gap
    // alone is not enough (lib/betFigures.ts NOT_A_PICK: lower confidence, an unproven topic, or a failed price check).
    if (!rated) return { label: "NOT RATED", good: false, line: `${NOT_A_PICK}.${gapNotEnough(r.chance, r.price, !!data?.honest, side === data?.side)}${data?.honest ? ` The chance below is what ${cur.base.shown?.basis === "sharp" ? "sharp sportsbooks say" : "the market's price says"}, not a promise.` : ""}` };
    const st = stars({ roi_pct: (r.chance * r.multiplier - 1) * 100, model_neff: cur.base.n });
    const gp = r.gap === null ? null : Math.round(Math.abs(r.gap) * 100);
    // Under one point the Gap tile keeps a decimal ("+0.6 pts", lib/betFigures gapPts), and this line rounded it up: "1 point above"
    // beside "+0.6 pts" (Jan 2). The same number in both.
    const pl = (n: number) => (r.gap !== null && Math.abs(r.gap) < 0.01 ? gapWords(r.gap) : `${n} ${n === 1 ? "point" : "points"}`);
    // under half a point apart it read "Overpriced … Our chance is 0 points below the price" (Dec 27): said as what it is
    const gapLine = gp === null ? "" : gp === 0 ? GAP_NONE : r.gap! >= 0 ? `Our chance is ${pl(gp)} above the price.` : `Our chance is ${pl(gp)} below the price.`;
    // The label is after the fee, the gap before it (Jan 1): a bet a point under our chance, with a fee of more than a point, read
    // "OVERPRICED … Our chance is 1 point above the price." Said as what happened.
    if (!st && gp !== null && gp > 0 && r.gap! > 0) return { label: "OVERPRICED", good: false, line: `Priced above our chance once the fee is counted. Before the fee, our chance is ${pl(gp)} above the price.` };
    if (!st) return { label: "OVERPRICED", good: false, line: `Priced above our chance. ${gapLine}` };
    if (st.n === 1) return { label: "FAIR", good: false, line: `Fair. ${gapLine}` };
    // Plainer words (owner, Jan 1): "PRICED BELOW OUR CHANCE" read as jargon to a first-time visitor. Still a description of the price
    // against our chance, never advice to bet.
    return { label: "COSTS LESS THAN ITS CHANCE", good: true, line: `Costs less than its chance. ${gapLine}` };
  }, [r, cur, buyable, rated, data?.honest, side, data?.side]);
  // The other side, said aloud (Dec 28, accessibility review): tapping "Colts" swapped the whole answer (the verdict, the chance, the
  // payout) and a screen reader heard only the button. Said once the new side's numbers are worked out; cleared by a new answer.
  const switched = useRef(false);
  const [sideSaid, setSideSaid] = useState("");
  useEffect(() => {
    if (!switched.current || !cur) return;
    switched.current = false;
    setSideSaid(`Now showing ${cur.outcome}. ${verdict?.line ?? ""}`.trim());
  }, [cur, verdict]);
  useEffect(() => { setSideSaid(""); }, [data?.market.id]);
  // M2b: a bet that isn't rated shows the one plain chance line (sharp sportsbooks, else the market's own after fees), never our estimate.
  // A typed price moves the market's chance with it (price + fee); sharp sportsbooks' chance doesn't depend on the price.
  const shown = !rated && data?.honest ? cur?.base.shown : undefined;
  const plain = shown && r ? { basis: shown.basis, p: shown.basis === "sharp" || r.error ? shown.p : Math.min(0.99, r.price + cur!.base.feeRate * r.price * (1 - r.price)) } : null;

  // A deep link keeps one screen of height (so the footer stays below the fold whether the answer is the tall result, the missing note or the short limit card, and nothing moves when it arrives); the limit card itself is only as tall as its text (T-wt2g), and once it shows the screenful is released (T-wt2i: it left ~550 px of empty space under a 158 px card; the footer rises into view, which the reviewer's 0.02 budget has to absorb, see launch-wt2i).
  return (
    <div className={`flex flex-col gap-5 [--check-h:1000px] md:[--check-h:700px] [--miss-h:640px] ${deepLink && !(limitedNow && found?.kind === "limit") ? "min-h-[100svh]" : ""}`} data-testid="check-page">
      {opening}
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="check-q">Bet link or words</label>
        <input ref={early} id="check-q" name={FIND} /* Check pressed before the code starts: the page itself opens /check?find=… */ value={text} onChange={(e) => { setText(e.target.value); if (!busy) setDeepPending(false); setFound((f) => (f?.kind === "error" || f?.kind === "missing" ? null : f)); /* the note was about the old words */ }} placeholder="Team, topic or a link"
          /* a phone's keyboard: the big key says Search (as in the header search), and it leaves a team name, a ticker or a pasted link as typed */
          enterKeyHint="search" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          /* and no browser list of things typed here before: it opens over our own results, which show while typing (the Parlay box does the same) */
          autoComplete="off"
          className="min-h-[52px] min-w-0 flex-1 rounded-button border border-border bg-surface px-3.5 text-base text-text placeholder:text-muted" />
        <button type="submit" disabled={busy} className="min-h-[52px] rounded-button bg-accent px-5 text-[15px] font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60">Check</button>
      </form>

      <p data-testid="check-free-line" className="-mt-1 min-h-5 text-[13px] text-faint">{/* the row is always there, so the plan arriving moves nothing */}
        {freeKnown && <>Free plan: {left === null ? "1 check a day" : left === 1 ? "1 check left today" : `${left} checks left today`} · <Link href="/pricing" className="-my-3 inline-block py-3 font-semibold text-text">Unlimited with Pro<LinkPending late /></Link></>}
      </p>

      {/* Dec 24: the page opened as a blank box. One-tap searches for sports with open bets today; the row keeps its height, so the words
          arriving move nothing, and it goes once there is something on screen. */}
      {blank && (
        <div data-testid="check-examples" className="-mt-2 flex min-h-11 flex-wrap items-center gap-2">
          {exampleChips}
        </div>
      )}

      {/* one fixed-height status row so loading never shifts the page */}
      {/* rows that arrive while typing came from no tap: a screen reader hears how many there are (not shown: the rows are the sighted answer) */}
      <div className="min-h-6 text-[13px] text-muted" role="status" aria-live="polite">{busy || awaitingOpened ? "Looking it up…" : hits.length > 0 && !showing ? <span data-testid="check-found">{foundText(hits.length, freeKnown && left !== 0 && hits.filter((h) => !h.id.startsWith(KALSHI_ID_PREFIX)).length > 1, (me ? signedOutHere : limitedOut || noSession) && hits.every((h) => h.id.startsWith(KALSHI_ID_PREFIX)))}</span>
        /* read out when the answer lands (Dec 27): a screen reader heard "Looking it up…" and then nothing; the result itself is not a live region */
        : showing ? <span className="sr-only" data-testid="check-answer-said">{found?.kind === "limit" ? ANSWER_LIMIT : sideSaid || ANSWER_READY}</span> : ""}</div>

      {hits.length > 0 && (
        <ul data-testid="check-hits" className="flex flex-col gap-2">
          {hits.map((h) => (
            <li key={`${h.id}-${h.side_index}`}>
              <button type="button" data-check-hit onClick={() => { if (h.id.startsWith(KALSHI_ID_PREFIX)) push(openHref(h)); else { picked.current = true; lastHits.current = hits; const to = `/check?m=${encodeURIComponent(h.id)}&side=${h.side_index}`; if (window.location.pathname + window.location.search !== to) { goingTo.current = to; window.history.pushState(null, "", to); } /* a double tap added the address twice, and the first Back then did nothing (Dec 27) */
                  /* The address already names this bet (Dec 28): its result was on screen, or its lookup had failed, then new words were typed and its
                     row tapped. Nothing changed in the address, so nothing happened at all. It is looked up again (the same bet and side is free on
                     every plan). Not for the second tap of a double tap, whose first tap is still on its way. */
                  else if (goingTo.current !== to) { goingTo.current = to; void run({ m: h.id, side: h.side_index }); } } /* in place: useSearchParams sees it, no trip to the server, and the search box keeps its words (the plain /check is another copy of the page). A step in the history, so Back returns to these rows. */ }}
                /* the chevron says the row opens something (Dec 28). Two borders of an empty box, not a "›" character: styled-in text is still
                   read out by screen readers, after every row. */
                className="grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 rounded-card border border-border bg-surface px-3 py-2 text-left text-sm hover:border-accent-border after:col-start-3 after:row-start-1 after:size-2 after:rotate-45 after:border-r-2 after:border-t-2 after:border-faint after:content-['']">
                {/* four lines, not two (Dec 28): zoomed in, or with larger text, "Chiefs to win by 10 or more points (vs…" lost the other team,
                    which is what tells two rows apart. Still capped, for a title that is a paragraph. */}
                {/* Signed out, a Kalshi bet opens on its own page, which asks for a free account first. The row looked like every other
                    one, so the tap ended on "Sign up free to see…" under a page that had just said a check is free (walk-through, Jan 1).
                    It says so before the tap. Known from the request's cookie until /api/me answers, so the line is in the row's first
                    paint and no row grows under a thumb. Last in the row's order, so it is read after the bet and its side; a second
                    row of the grid, so it sits under the title. */}
                <span data-testid="check-hit-title" className="line-clamp-4 min-w-0 break-words">{h.question}</span>
                <span className="text-muted">{h.outcome}</span>
                {(me ? signedOutHere : limitedOut || noSession) && h.id.startsWith(KALSHI_ID_PREFIX) && <span data-testid="check-hit-signup" className="col-span-3 -mt-1 text-xs text-muted">{KALSHI_ROW_SIGNUP}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!showing && !parseLink(text) && moreHits(hits.length) && <p data-testid="check-more" className="text-sm text-muted">{moreHits(hits.length)}</p>}
      {!busy && hits.length === 0 && text && found === null && null}

      {found?.kind === "missing" && (
        <p data-testid="check-missing" data-check-answer tabIndex={-1} role="alert" style={deepLink ? { minHeight: "var(--miss-h)" } : undefined} className="scroll-mt-3 rounded-card border border-border bg-surface p-4 text-sm text-soft">{found.text ?? "We couldn't find an open bet at that link. Try searching by words above."}</p>
      )}
      {/* announced (Dec 25): these two answers were plain text, so a screen reader heard nothing after a tap on Check that failed */}
      {/* keyed by the attempt: "Try again" failing again shows the same words, and an alert whose words did not change is not read out twice */}
      {found?.kind === "error" && <p key={found.nth ?? 0} role="alert" data-testid="check-problem" className="rounded-card border border-border bg-surface p-4 text-sm text-soft">{found.text}</p>}
      {/* A bet's lookup that never got an answer (Dec 28): the message said "try again" and there was nothing to try it with. A row tapped
          on a weak signal left an empty page (the rows had gone), and a result's own address opened with no signal left only the browser's
          reload. The same lookup, one tap away. A search or a pasted link that failed needs none: "Check" is still there with the words in the box. */}
      {found?.kind === "error" && found.again && (
        <button type="button" data-testid="check-again" disabled={busy} onClick={() => { picked.current = true; /* the answer takes the focus this button gives up */ void run(found.again!, found.pasted); /* a pasted Kismet link still takes its own address when the retry works */ }}
          className="flex min-h-12 w-full items-center justify-center rounded-button border border-accent-border bg-surface px-4 text-[15px] font-bold text-accent hover:border-accent disabled:opacity-60">Try again</button>
      )}
      {found?.kind === "error" && found.anyDay && (
        <button type="button" data-testid="check-any-day" disabled={busy} onClick={() => { const w = found.anyDay!; setText(w); toHits.current = true; void search(w); }}
          className="flex min-h-12 w-full items-center justify-center rounded-button border border-accent-border bg-surface px-4 text-[15px] font-bold text-accent hover:border-accent disabled:opacity-60">{anyDayLabel(found.anyDay)}</button>
      )}
      {/* Nothing matched (Dec 27): the card said "Try a team or a topic" and the one-tap examples had gone with the first search, so it was
          a dead end. The same examples, under the message. */}
      {found?.kind === "error" && found.text === NO_MATCH_TEXT && examples.length > 0 && (
        <div data-testid="check-examples-again" className="-mt-1 flex min-h-11 flex-wrap items-center gap-2">
          {exampleChips}
        </div>
      )}
      {found?.kind === "limit" && (
        <div data-testid="check-upgrade" data-check-answer tabIndex={-1} className="scroll-mt-3 flex flex-col items-start gap-3 rounded-card border border-accent-border bg-surface p-5">
          {/* Signed out (Jan 1): the count is per connection, so a first-time visitor on a shared one (a phone network, an office) can
              meet this card before checking anything, and its only way on was "See plans". A free account has a count of its own. */}
          <p className="text-sm text-soft">{signedOutHere ? LIMIT_SIGNED_OUT : "Free includes 1 bet check a day, and you've used it. Pro and Premium check as many bets as you like."}</p>
          {/* when the next one comes: worked out in the browser (the card can be in the server's HTML), in a line that is always there, so it moves nothing */}
          <p data-testid="check-next" className="-mt-1 min-h-5 text-[13px] text-muted">{nextCheck}</p>
          {signedOutHere ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Link href={`/signup?next=${encodeURIComponent(limitNext(found.ask, sp.toString()))}`} data-testid="check-limit-signup" className="inline-flex min-h-11 items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">Sign up free<LinkPending late /></Link>
              <Link href="/pricing" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-hover underline-offset-4 hover:underline">See plans<LinkPending late /></Link>
            </div>
          ) : (
            <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">See plans<LinkPending late /></Link>
          )}
          {/* Dec 24: the card never said the paid plans start free. The plan cards' own line, for those who can still have the trial.
              The line's room is always there (who is asking is known a moment after the card), so nothing moves when it fills in. */}
          <p data-testid="check-trial" className="-mt-1 min-h-4 text-xs text-muted">{/* beside "Sign up free" it names the paid plans: the short line read as if the free account lasted 7 days */}{!trialOpen(me) ? "" : signedOutHere ? LIMIT_TRIAL_NOTE_OUT : LIMIT_TRIAL_NOTE}</p>
        </div>
      )}

      {!data && awaited && loading && found?.kind !== "limit" && <div data-testid="check-skeleton" aria-hidden="true" className="min-h-[var(--check-h)] animate-pulse rounded-card border border-border bg-surface" />}

      {data && cur && r && (
        <div aria-label="Check result" role="region" data-check-answer tabIndex={-1} style={{ minHeight: "var(--check-h)" }} className="scroll-mt-3 flex flex-col gap-3">
          <section data-testid="check-verdict-card" className={`flex flex-col gap-3.5 rounded-hero border bg-surface p-[18px] ${verdict?.good ? "border-accent" : "border-border"}`}>
            <div className="flex items-center justify-between gap-3">
              {/* the event's name, unless the title already says it: "Colts vs. Texans" sat right above "Colts vs. Texans" (lib/format eventLineOver) */}
              <span data-testid="check-event" className="text-[13px] text-faint">{eventLineOver(data.market.event, cur.title)}</span>
              {verdict && <span data-testid="check-verdict" className={`rounded-full px-2.5 py-1 text-xs font-extrabold tracking-[0.06em] ${verdict.good ? "bg-accent text-on-accent" : "bg-surface-2 text-text"}`}>{verdict.label}</span>}
            </div>
            <div>
              <h2 className="font-heading text-[20px] font-bold leading-tight">{cur.title}</h2>
              {/* Which site (Jan 1): the homepage's card for this game is Kalshi's ("82% chance"), this one was Polymarket's ("99%"), and nothing
                  near the numbers said so: the only mention is the small print at the foot of the card. */}
              <p data-testid="check-yours" className="text-[15px] text-muted">Your bet: {cur.outcome}, on {data.market.id.startsWith(KALSHI_ID_PREFIX) ? "Kalshi" : cur.base.venue === "us" || data.market.venue === "polymarket-us" ? "Polymarket US" : "Polymarket"}</p>{/* the same rule as the small print at the foot of the card */}
            </div>

            <div role="group" aria-label="Side" className="flex flex-wrap gap-2">
              {data.sides.map((s) => (
                <button key={s.index} type="button" aria-pressed={s.index === side}
                  onClick={() => { switched.current = s.index !== side; showSide(s.index); fill(s.base.ask); }}
                  className={`min-h-11 rounded-input border px-4 text-sm font-semibold ${s.index === side ? "border-accent bg-accent-bg text-accent" : "border-border text-soft"}`}>
                  {s.outcome}
                </button>
              ))}
            </div>

            {r.error === "no_model" ? (
              <p data-testid="check-nomodel" className="text-sm text-soft">{ERROR_TEXT.no_model}</p>
            ) : (
              <>
                <dl className="grid grid-cols-3 gap-2">
                  {plain
                    ? <Stat id="chance" label="Chance" value={chancePct(plain.p)} accent />
                    : <Stat id="chance" label="Our chance" value={chancePct(r.chance)} accent /> /* was "We say" (Jan 1): the line under the tiles calls it "our chance" */}
                  <Stat id="market" label="Price" /* "Kalshi price" was tried (Jan 1): two lines in a tile this wide */ value={r.error || (!buyable && fromMarket) ? "—" : (data.market.id.startsWith(KALSHI_ID_PREFIX) ? kalshiPct : pricePct)(r.marketPct)} /* as its own card prints it */ />
                  <Stat id="mult" label="Pays" value={r.multiplier === null ? "—" : paysTile(r.multiplier, data.market.id)} />
                </dl>
                {plain && <p data-testid="check-chance-line" className="text-[15px] font-semibold text-text">{chanceLineText(plain)}</p>}
                {verdict && <p data-testid="check-verdict-line" className="text-[15px] leading-normal text-muted">{verdict.line}</p>}
              </>
            )}
          </section>

          {/* The way on, right under the answer (Dec 28, five-second review). It was the last thing on the page, after the price and stake
              boxes, the gap, the score and "Want a bigger payout?": someone who had their answer saw more numbers and nothing to do. */}
          {/* keyed by the bet: an open panel stayed open, on the last bet's venue, over the next bet checked ("Check this instead") */}
          <HowToBet key={data.market.id} links={data.market.links} side={cur.outcome} />

          <section aria-label="Change the numbers" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
            <h3 className="text-[15px] font-bold">Try a different price or stake</h3>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-[13px] text-muted">Price (%)
                <input data-testid="check-price" inputMode="decimal" value={priceText} onChange={(e) => setPriceText(numberChars(e.target.value))}
                  className="min-h-11 rounded-input border border-border bg-input px-3 text-base text-text" />
              </label>
              <label className="flex flex-col gap-1 text-[13px] text-muted">Stake ($)
                <input data-testid="check-stake" inputMode="decimal" value={stakeText} onChange={(e) => setStakeText(numberChars(e.target.value))}
                  className="min-h-11 rounded-input border border-border bg-input px-3 text-base text-text" />
              </label>
            </div>

            {data.kalshi?.prices[side] != null && (
              <p data-testid="check-kalshi" className="text-[13px] text-soft">
                Kalshi&apos;s own price for {cur.outcome} is {kalshiPct(data.kalshi.prices[side]!)}.{" "}
                <button type="button" className="min-h-11 text-accent underline" onClick={() => fill(data.kalshi!.prices[side]!)}>Use it</button>
              </p>
            )}
            <div data-testid="check-error" className="min-h-[1.5rem] text-[13px] text-negative" role="alert">{r.error && r.error !== "no_model" ? ERROR_TEXT[r.error] : stakeBad ? ERROR_TEXT.stake_range : ""}</div>

            {r.error !== "no_model" && (
              <>
                {/* A bet we don't rate has no gap, win-chance tile or score to show (Gate 2, above). They were three tiles holding a dash each,
                    one of them "Chance to win —" right under "We say 91%": it read as broken (Dec 27). Only a rated bet gets them now. */}
                {rated && <dl className="grid grid-cols-2 gap-2">
                  <Stat id="edge" label="Gap (points)" value={r.gap === null || r.chance === null ? "—" : gapPts({ ask: r.price, win_prob: r.chance, fee: 0, edge: 0 })} />
                  <Stat id="win-chance" label="Chance to win" value={r.chance === null || r.error ? "—" : chancePct(r.chance)} />
                </dl>}
                {(rated || (r.payout !== null && !r.error)) && <div className="rounded-inner border border-border bg-surface-2 p-4">
                  {rated && <div className="flex items-baseline gap-3">
                    <span data-testid="chk-score" className="font-heading text-[40px] font-bold leading-none text-accent">{r.score === null ? "—" : r.score}</span>
                    <span data-testid="chk-score-label" className="text-sm text-muted">{SCORE_LABEL}</span>
                  </div>}
                  {rated && r.score !== null && <p data-testid="chk-score-means" className="mt-1 text-[13px] text-muted">{SCORE_MEANS}</p>}
                  {rated && r.edge !== null && !r.error && <p data-testid="chk-netedge" className="mt-1 text-[13px] text-soft">After the fee: {pts(r.edge)} of win chance over the price.</p>}
                  {/* T-cov2: the same has-an-edge answer as the bet's card (lib/data/edge.ts), for the side the server checked */}
                  {/* only while the box holds the listed price (Dec 27): with a higher price typed it stood under "Overpriced … 14 points below
                      the price", and under "Price must be between 1% and 99%" with the box emptied, and read as the opposite answer */}
                  {rated && fromMarket && !r.error && <p data-testid="chk-pick" className="mt-1 text-[13px] text-soft">Passes our checks at the listed price.</p>}
                  {r.payout !== null && !r.error && (
                    <p className={`${rated ? "mt-2 " : ""}text-[13px] text-soft`}>A {cash(r.stake) /* to the cent, as typed: a $10.50 stake read "A $11 bet brings back $15.88", which $11 does not (Dec 27) */} bet brings back {cash(r.payout)} if it wins. Any single bet can lose.</p>
                  )}
                </div>}
              </>
            )}

            <details className="text-[13px] text-muted">
              <summary className="min-h-11 cursor-pointer py-2">Why this number?</summary>
              <p data-testid="check-basis" className="pb-2">{cur.basis}</p>
              {/* the score's formula is the basis one tap away (CLAUDE.md rule 3), not part of the plain default view. It explains the score, so
                  it is here only when the score is: a bet we don't rate shows no score (Dec 27), and "Score = 50 + 250 × …" explained a number
                  that wasn't on the page. Where the chance comes from, the line above, is always here. */}
              {rated && r.error !== "no_model" && <p data-testid="check-formula" className="pb-2 leading-relaxed">{SCORE_FORMULA}</p>}
            </details>
            {cur.base.venue !== "intl" && (
              <p data-testid="check-venue" className="text-xs text-muted">{cur.base.venue === "us" ? US_SMALL_PRINT : !onUs ? INTL_ONLY : data.market.venue === "polymarket-us" ? US_SMALL_PRINT : US_OTHER_SIDE}</p>
            )}
            {(cur.base.venue !== "intl-only" || onUs) && (
              <LogBetButton key={`${data.market.id}:${side}`} className="w-full sm:w-auto" price={Number.isNaN(price) ? undefined : price} stakeUsd={Number.isNaN(stake) ? undefined : stake}
                target={{ id: data.market.id, question: data.market.question, category: data.market.category, niche: data.market.niche, side_index: side, outcome: cur.outcome, win_prob: cur.base.winProb }} />
            )}
          </section>
          {bigger && (
            <section data-testid="check-bigger" className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
              <h3 className="text-[15px] font-bold">Want a bigger payout?</h3>
              <p className="text-sm leading-normal text-muted">{bigger.question} pays {paysAfterFee(bigger.pays, bigger.id)}. {bigger.basis ? `${chanceLineText({ p: bigger.chance, basis: bigger.basis })}.` : `We give it ${chancePct(bigger.chance)}, the price says ${pricePct(bigger.price)}.`}</p>
              {/* Free's one check a day is the result above, so "Check this instead" could only ever open "you've used it" (Dec 27): it
                  read as bait. With none left the card says so, and the way on is the plans. */}
              {left === 0
                ? <p data-testid="check-bigger-used" className="flex min-h-11 flex-wrap items-center gap-x-1.5 text-[13px] text-faint">{BIGGER_USED} <Link href="/pricing" className="-my-3.5 inline-block py-3.5 font-semibold text-text">Unlimited with Pro<LinkPending late /></Link></p>
                : <Link href={`/check?m=${encodeURIComponent(bigger.id)}&side=${bigger.side_index}`} className="flex min-h-11 items-center text-[15px] font-semibold text-accent">Check this instead</Link>}
            </section>
          )}
          {/* last on the page, so its arrival (once /api/me answers) moves nothing above it */}
          {me && me.auth && !me.demo && !me.user && (
            <section data-testid="check-signup" className="flex flex-col gap-2 rounded-card border border-accent-border bg-surface p-4">
              <h3 className="text-[15px] font-bold">{SIGNUP_CARD.title}</h3>
              <p className="text-sm leading-normal text-muted">{SIGNUP_CARD.body}</p>
              <Link href="/signup" className="mt-1 flex min-h-12 items-center justify-center rounded-button bg-accent px-4 text-[15px] font-bold text-on-accent hover:bg-accent-hover">{SIGNUP_CARD.cta}<LinkPending late /></Link>
              <p className="text-center text-xs text-faint">{SIGNUP_CARD.note}</p>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ id, label, value, accent = false }: { id: string; label: string; value: string; accent?: boolean }) {
  return (
    // The number fits its tile (Dec 28). Three tiles share the row, and at a fixed 24 px "1.16x" was wider than its tile on a narrow
    // screen (a phone zoomed to 150%) and with the phone's text set larger: it ran over the tile's edge. The size now follows the
    // screen's width between those limits, and the tile gives up a little padding when narrow.
    <div className="flex min-w-0 flex-col justify-between rounded-[12px] bg-surface-2 px-[10px] py-2.5 max-[359px]:px-[6px]">{/* a label on two lines (320 px) keeps the numbers level */}
      <dt className="text-xs font-bold uppercase tracking-[0.08em] text-faint">{label}</dt>
      <dd data-testid={`chk-${id}`} className={`font-heading text-[clamp(1rem,6.4vw,1.5rem)] font-extrabold leading-tight ${accent ? "text-accent" : ""}`}>{value}</dd>
    </div>
  );
}
