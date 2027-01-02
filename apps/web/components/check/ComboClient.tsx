"use client";
// /check/combo (SPEC F2). Add legs by words or by pasted link (or a card link: ?m=<id>&side=<0|1>). A leg is looked up without
// any model numbers (/api/check/leg). The set is scored only when the person taps "Check this combo" (/api/check/combo, ONE
// Free check for that set); the numbers, and the weakest-leg suggestion, are computed here from what it returns.
import { parlayGapLine } from "@/lib/kalshiChance";
import { startedText } from "@/lib/check/started-link";
import { shareOrCopy } from "@/lib/copyText";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useEarlyText } from "@/lib/earlyText";
import { moreHits } from "@/lib/check/moreHits";
import type { CheckSearchResponse } from "@/app/api/check/search/route";
import { twoWinners } from "@/lib/check/onlyOneWins";
import { checkCombo, comboLegsFor, legLimitText, legLine, MAX_COMBO_LEGS, MIN_COMBO_LEGS, sameEvents, sameEventAdvice, type ComboLeg } from "@/lib/check/combo";
import { addStored, comboUrl, parseLegsParam, readStored, writeStored } from "@/lib/check/comboLegs";
import { COMBO_CHECK_FREE_NOTE, COMBO_LIMIT_USED, SHORT_WORDS } from "@/lib/check/copy";
import { useMe } from "@/lib/me";
import { useCombo } from "@/components/combo/useCombo";
import { kismetBet, kismetParlay, linkToSend, LONG_LINK, parseLink, unreadLinkText } from "@/lib/check/parse-link";
import type { ComboLegsResponse, LegLookup } from "@/lib/check/response";
import { SCORE_FORMULA } from "@/lib/check/score";
import { multX } from "@/lib/card";
import { PARLAY_STAKE, parlayStakePays, parlayX } from "@/lib/parlay";
import { cleanEventLine } from "@/lib/format";
import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";
import { chancePct } from "@/lib/chance";
import { fetchEnds } from "@/lib/fetchEnds";
import { useCameBack } from "@/lib/online";
import { fetchTwice } from "@/lib/ask";

const pts = (e: number) => { const v = Math.round(e * 100); return `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v)} ${Math.abs(v) === 1 ? "point" : "points"}`; };

type Listed = { key: string; marketId: string; side: 0 | 1; question: string; outcome: string; eventId: string; game?: string; event: string; price: number };
type Ref = { m: string; side: 0 | 1 };
type Scored = { setKey: string; legs: Map<string, { base: ComboLeg["base"]; basis: string }> };
const listed = (d: LegLookup): Listed => ({ key: `${d.market.id}:${d.side}`, marketId: d.market.id, side: d.side, question: d.market.question, outcome: d.outcome, eventId: d.market.event_id, ...(d.market.game ? { game: d.market.game } : {}), event: d.market.event, price: d.price });
const setKeyOf = (legs: Listed[]) => legs.map((l) => l.key).sort().join("|");

export function ComboClient({ reserve = 0, path, below }: { reserve?: number; path?: string; below?: ReactNode }) {
  const sp = useSearchParams();
  const [legs, setLegs] = useState<Listed[]>([]);
  const [text, setText] = useState("");
  const early = useRef<HTMLInputElement>(null);
  useEarlyText(early, setText);
  const [busy, setBusy] = useState(false);
  const [scoring, setScoring] = useState(false);
  const [note, setNote] = useState("");
  // What a shared link left out. Kept apart from `note`, which every check clears: on Pro the check starts by itself, so "Some bets in that link
  // aren't open any more" was gone before anyone read it, over the payout of a smaller parlay (Dec 31). Goes when a bet is added or looked up.
  const [linkNote, setLinkNote] = useState("");
  const [lost, setLost] = useState<Ref[]>([]);   // bets of a link whose lookup got no answer: kept in the address, and asked for again on a tap
  const [limit, setLimit] = useState(false);
  const [scored, setScored] = useState<Scored | null>(null);
  const [hits, setHits] = useState<CheckSearchResponse["markets"]>([]);
  const [loaded, setLoaded] = useState(false);   // the legs of this tab (or of the link) are in; until then the legs region is hidden, not moved
  const [known, setKnown] = useState<Map<string, ComboLeg["base"]>>(new Map());   // every leg's numbers once scored: they stay after a 429 or an added leg
  const [copied, setCopied] = useState("");
  const [engaged, setEngaged] = useState(false);   // the person has started adding: from then on the page keeps its reserved height
  const [incoming, setIncoming] = useState(false);   // a leg is being looked up: its room is held from the tap, so it lands in it
  const [touch, setTouch] = useState(false);   // a touch device: the link button opens the share sheet
  const [tried, setTried] = useState("");   // the last set of bets scored without a tap (Pro and Premium): one try each, then the button is there
  const me = useMe();
  // the plan the server already wrote on <body> until /api/me answers, so the box never swaps a button for an answer (read once the legs are in: client only)
  const hint = loaded ? document.body.dataset.tier : undefined;
  const tier = me?.tier ?? (hint === "pro" || hint === "premium" ? hint : undefined);
  const maxLegs = tier ? comboLegsFor(tier) : MAX_COMBO_LEGS;   // the plan's legs (Free 3, Pro 4, Premium no limit); the server enforces it too
  const planRef = useRef({ tier, maxLegs });   // read by add(), which the ?m= effect calls once
  planRef.current = { tier, maxLegs };
  const trayLegs = useCombo((c) => c.legs.length);   // Premium's combo tray is fixed to the bottom of the screen: leave room under the page for it
  const textRef = useRef(text);
  textRef.current = text;
  const legsRef = useRef(legs);
  legsRef.current = legs;
  const started = useRef("");
  const seq = useRef(0);
  const asked = useRef(0);   // the newest search
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);   // the search queued while typing (150 ms after the last letter)
  const box = useRef<HTMLDivElement>(null);

  // The legs come from the link (?legs=id:side,... : a shared or reloaded URL, scored again when it says check=1), else from what this
  // tab kept (a card, the drawer or /m added them). Until they are in, the legs region is hidden (it keeps its place), so restoring
  // them moves nothing visible.
  useEffect(() => {
    const refs = parseLegsParam(sp.get("legs"));
    void (async () => {
      let initial: Listed[];
      if (refs.length) {
        setBusy(true);
        const got = await Promise.all(refs.map((r) => lookup({ m: r.m, side: r.side })));
        initial = got.filter((x): x is Listed => !!x && x !== "lost");
        setLost(refs.filter((_, i) => got[i] === "lost"));
        if (got.includes(null)) setLinkNote(got.every((x) => !x) ? "None of the bets in that link are open any more." : "Some bets in that link aren't open any more.");
        setBusy(false);
      } else initial = readStored();
      legsRef.current = initial; setLegs(initial);
      setLoaded(true);
    })();
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- once, on mount

  useEffect(() => { setIncoming(false); }, [legs.length]);   // a leg arrived or went: the held room is the list's own now
  useEffect(() => { setTouch(window.matchMedia("(pointer: coarse)").matches); }, []);
  // the search dropdown closes on Escape or a tap outside it; a layout effect, so it listens from the moment the list shows, not a beat later
  useLayoutEffect(() => {
    if (!hits.length) return;
    // Closing also drops any answer still on its way (asked) and the search that typing had queued (typing): typed words followed at once
    // by Add ran the search twice, and the second answer opened the list again after it was closed (Dec 24: 10 times out of 10).
    const close = () => { asked.current++; if (typing.current) clearTimeout(typing.current); setHits([]); };
    const away = (e: Event) => { if (box.current && !box.current.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [hits.length]);

  // Results while typing (Dec 24): the box waited for a tap on Add. A link is not words: it is added when pasted, or with Add.
  const words = text.trim();
  useEffect(() => {
    if (words.length < 2 || words.length > 120 || parseLink(words) || kismetBet(words) || kismetParlay(words) || unreadLinkText(words)) return setHits([]);
    const ac = new AbortController();
    const t = setTimeout(() => void search(words, ac.signal), 150);
    typing.current = t;
    return () => { clearTimeout(t); ac.abort(); };
  }, [words]);

  async function search(q: string, signal?: AbortSignal) {
    const mine = ++asked.current;
    try {
      const r = await fetchEnds(`/api/check/search?${new URLSearchParams({ q, kalshi: "first" })}`, { signal });
      if (r.status === 400) return mine === asked.current ? setNote(SHORT_WORDS) : undefined;
      if (!r.ok) throw new Error(String(r.status));
      const { markets: list, any_day } = (await r.json()) as CheckSearchResponse;
      if (mine !== asked.current) return;   // a bet was picked, or newer words were typed: a late answer would wipe the note and reopen the list
      setHits(list);
      setNote(list.length ? "" : any_day ? `No open bets for that day. Try "${any_day}".` : "No open bets match those words.");
    } catch { if (mine === asked.current && !signal?.aborted) setNote("Search is unavailable right now."); }
  }

  /** One leg's lookup (no model numbers, not a check). null = not open; "lost" = no answer, which said "aren't open any more" too and
   *  dropped the bet from the parlay (Dec 25). */
  async function lookup(body: { m?: string; link?: string; side?: 0 | 1 }): Promise<Listed | null | "lost"> {
    try {
      const r = await fetchTwice("/api/check/leg", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return r.ok ? listed((await r.json()) as LegLookup) : r.status === 404 || r.status === 400 ? null : "lost";
    } catch { return "lost"; }
  }

  /** `pasted`: the box's words when they are only now being put in it (a paste), so the box is emptied once the bet is in. */
  async function add(body: { m?: string; link?: string; side?: 0 | 1 }, pasted?: string) {
    asked.current++;
    // a bet that is already a leg is refused on the page: no lookup, no room held for a leg that is not coming
    if (body.m && legsRef.current.some((x) => x.marketId === body.m)) { setHits([]); setNote("That bet is already in your parlay."); return; }
    const typed = (pasted ?? body.link ?? textRef.current).trim();
    if (body.link) {   // without a long tail of tracking; null: the address itself is longer than the route takes (Dec 25)
      const link = linkToSend(body.link);
      if (!link) { setHits([]); return setNote(LONG_LINK); }
      body = { ...body, link };
    }
    setEngaged(true); setIncoming(true); setBusy(true); setNote(""); setLinkNote(""); setHits([]);
    try {
      const r = await fetchEnds("/api/check/leg", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (r.status === 404) return setNote((await startedText(r)) ?? "We couldn't find an open bet at that link.");
      if (!r.ok) return setNote("Something went wrong. Try again in a moment.");
      const found = (await r.json()) as LegLookup | { hits: CheckSearchResponse["markets"] };
      if ("hits" in found) { setHits(found.hits); return setNote("Which bet in that game?"); }   // a Kalshi game's link
      const l = listed(found);
      const cur = legsRef.current;
      // A polymarket.com EVENT link (no market in it) resolves to one of that event's markets, which may not be the one already in the
      // combo: when the event already has a leg, that is a duplicate too (to add another market of it, paste that market's own link).
      // Polymarket US is different: /event/<slug> and /market/<slug> both name ONE market (its aec-... twin), so only the same market
      // id is a duplicate (addStored below).
      const asked = body.link ? parseLink(body.link) : null;
      if (asked && asked.parts.length === 1 && asked.venue === "polymarket" && cur.some((x) => x.eventId === l.eventId)) return setNote("That bet is already in your parlay.");
      const plan = planRef.current;
      const r2 = addStored(cur, l, plan.maxLegs);
      if (r2.refused === "duplicate") return setNote("That bet is already in your parlay.");
      if (r2.refused === "full") return setNote(plan.tier && plan.tier !== "premium" ? legLimitText(plan.tier) : `A parlay holds at most ${MAX_COMBO_LEGS} bets.`);
      legsRef.current = r2.legs; setLegs(r2.legs); setText((t) => (t.trim() === typed ? "" : t)); setIncoming(false);   // the next team, typed while this one was looked up, stays
    } catch { setNote("Couldn't reach Kismet. Check your connection and try again."); }
    finally { setBusy(false); }   // a refusal (404, network, duplicate, full) keeps the room it held: giving it back would move the page
  }

  /** One bet out. "A parlay holds at most 10 bets." is no longer the news once there is room. */
  const removeLeg = (at: number) => { setLinkNote(""); setLegs(legs.filter((_, j) => j !== at)); };

  /** A shared parlay's link, pasted: its bets join the ones already here. */
  async function addParlay(link: string, all: Ref[]) {
    asked.current++;
    setEngaged(true); setIncoming(true); setBusy(true); setNote(""); if (link) setLinkNote(""); setHits([]);   // "Try again" on a bet that didn't load has no link: what the link left out still holds
    const have = new Set(legsRef.current.map((l) => l.marketId)), fresh = all.filter((r) => !have.has(r.m));
    try {
      const got = await Promise.all(fresh.map((r) => lookup(r)));
      let next: Listed[] = legsRef.current, full = false;
      for (const l of got) {
        if (!l || l === "lost") continue;
        const r = addStored(next, l, planRef.current.maxLegs);
        if (r.refused === "full") { full = true; break; }
        next = r.legs as Listed[];
      }
      const { tier: t, maxLegs: most } = planRef.current;
      if (next !== legsRef.current) { legsRef.current = next; setLegs(next); setIncoming(false); }
      setText((x) => (x.trim() === link ? "" : x));
      setLost(fresh.filter((_, i) => got[i] === "lost"));
      if (!all.length) setNote("We couldn't read any bets in that link.");
      else if (!fresh.length) setNote("Those bets are already in your parlay.");
      else if (full) setLinkNote(t && t !== "premium" ? legLimitText(t) : `A parlay holds at most ${most} bets.`);
      else if (got.every((l) => !l)) setNote("We couldn't find open bets at that link.");
      else if (got.some((l) => !l)) setLinkNote("Some bets in that link aren't open any more.");
    } finally { setBusy(false); }
  }

  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  // A card, the drawer or /m links here with ?m=<id>&side=<n>: add that bet once the tab's legs are in. The URL then holds the legs
  // (below), so a reload keeps them and never says "already in your combo".
  useEffect(() => {
    const m = sp.get("m");
    const key = `${m}|${sp.get("side")}`;
    if (!loaded || !m || started.current === key) return;
    started.current = key;
    // Left before the bet's answer came (Back, on a weak signal): the address is another page's by then, and it took the parlay's (Dec 28)
    void add({ m, side: sp.get("side") === "1" ? 1 : 0 }).then(() => here.current && window.history.replaceState(window.history.state, "", comboUrl(legsRef.current.map((l) => ({ m: l.marketId, side: l.side })), false, path)));
  }, [sp, loaded, path]);

  // Scoring is an explicit tap ("Check this combo"): one Free check for this set. The response carries every leg's inputs, so
  // removing legs afterwards (including "Drop that leg") recomputes here and never asks the server again. Adding a leg is a new set.
  async function checkNow(list: Listed[] = legsRef.current) {
    if (list.length < MIN_COMBO_LEGS || scoring) return;
    const mine = ++seq.current;
    setScoring(true); setLimit(false); setNote("");
    try {
      const r = await fetchEnds("/api/check/combo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ legs: list.map((l) => ({ m: l.marketId, side: l.side })) }) });
      if (mine !== seq.current) return;
      if (r.status === 429) { setLimit(true); setScored(null); return; }   // the legs keep the numbers they already have (known)
      if (r.status === 403) { const e = (await r.json().catch(() => null)) as { error?: string } | null; setNote(e?.error ?? "Your plan can't check this many bets."); return; }
      if (!r.ok) { setNote("Couldn't work out this parlay. Try again in a moment."); return; }
      const out = ((await r.json()) as ComboLegsResponse).legs;
      const map = new Map<string, { base: ComboLeg["base"]; basis: string }>();
      for (const d of out) map.set(`${d.m}:${d.side}`, { base: d.base, basis: d.basis });
      setScored({ setKey: setKeyOf(list), legs: map });
      setKnown((prev) => { const next = new Map(prev); for (const [k, v] of map) next.set(k, v.base); return next; });
    } catch { if (mine === seq.current) setNote("Couldn't reach Kismet. Check your connection and try again."); }
    finally { if (mine === seq.current) setScoring(false); }
  }

  const ready = !!scored && legs.length >= MIN_COMBO_LEGS && legs.every((l) => scored.legs.has(l.key));
  const combos: ComboLeg[] = useMemo(() => (ready ? legs.map((l) => ({ ...l, base: scored!.legs.get(l.key)!.base })) : []), [ready, legs, scored]);
  const c = useMemo(() => checkCombo(combos), [combos]);
  const never = twoWinners(legs);   // two winners of one game or title: no chance and no payout to show, and no check spent on it
  const n = ready && !never ? c.numbers : null;
  // Dec 24: Pro and Premium have no daily check limit, so the answer comes by itself once two bets are in, and again for every bet added
  // or a shared link opened. Signed out and Free tap "Check this parlay": that tap spends the day's one check, so nothing spends it for them.
  const missing = lost.filter((r) => !legs.some((l) => l.marketId === r.m));
  const setKey = setKeyOf(legs), paid = tier === "pro" || tier === "premium";
  const auto = loaded && paid && !never && !missing.length && legs.length >= MIN_COMBO_LEGS && legs.length <= maxLegs && !ready && !limit && tried !== setKey;
  useEffect(() => {
    if (!auto || scoring || busy) return;
    const t = setTimeout(() => { setTried(setKey); void checkNow(); }, 150);   // a second bet tapped right after lands in the same check
    return () => clearTimeout(t);
  }, [auto, scoring, busy, setKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Back after a while (Dec 28): the payout and the chance were from the prices of hours ago, with nothing saying so. Not on Free, where a
  // check is one of the day's.
  useCameBack(() => { if (ready && paid) void checkNow(); });
  const dropLeg = c.drop ? legs[c.drop.index] : null;
  const sameNow = legs.length >= MIN_COMBO_LEGS ? sameEvents(legs) : [];
  const plain = ready && combos.some((l) => l.base.n === null);   // a Kalshi price: no past bets of ours behind it, so a chance and a payout but no gap or score
  const gap = ready ? parlayGapLine(combos.map((l) => ({ title: l.question, gap: l.base.gap }))) : null;
  const sites = new Set(legs.map((l) => l.marketId.startsWith(KALSHI_ID_PREFIX))).size;
  const over = !!tier && legs.length > maxLegs;   // e.g. a Premium link opened on Free: shown, not scored, until legs are removed or the plan allows them

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q) return;
    setEngaged(true);
    const own = kismetBet(q);   // a link to a bet on Kismet, as the Share button copies it
    if (own) return void add(own, q);
    const parlay = kismetParlay(q);
    if (parlay) return void addParlay(q, parseLegsParam(parlay));
    if (parseLink(q)) return void add({ link: q });
    const unread = unreadLinkText(q);
    if (unread) { setHits([]); return setNote(unread); }
    setBusy(true); setNote(""); setLinkNote("");
    if (typing.current) clearTimeout(typing.current);   // Add asks now: the search queued by the typing would only ask the same thing again
    try { await search(q); } finally { setBusy(false); }
  }

  // The legs are kept in this tab and in the URL (a reload or a shared link brings them back; check=1 scores them again).
  // in the same step as they are drawn: a page left right after they appeared lost them (Dec 25)
  useLayoutEffect(() => { if (loaded) writeStored(legs); }, [legs, loaded]);
  useEffect(() => {
    if (!loaded) return;
    const m = new URLSearchParams(window.location.search).get("m");
    if (m && started.current !== `${m}|${new URLSearchParams(window.location.search).get("side")}`) return;   // a ?m= add is still to come: it writes the URL
    window.history.replaceState(window.history.state, "", comboUrl([...legs.map((l) => ({ m: l.marketId, side: l.side })), ...missing], ready && !missing.length, path));
  }, [legs, lost, ready, loaded, path]);   // eslint-disable-line react-hooks/exhaustive-deps -- missing comes from legs and lost

  async function copyLink() {
    const url = `${window.location.origin}${comboUrl(legs.map((l) => ({ m: l.marketId, side: l.side })), true)}`;
    const how = await shareOrCopy({ title: "A parlay on Kismet", url }, touch);
    if (how === "shut") return;
    setCopied(how === "shared" ? "Shared" : how === "copied" ? "Link copied" : touch ? "Couldn't copy the link" : "Couldn't copy. Copy the address bar instead.");
    setTimeout(() => setCopied(""), 2500);
  }

  const smallest = ready ? Math.min(...combos.map((l) => l.base.n ?? 0)) : null;

  return (
    <div className={`flex flex-col gap-5 ${trayLegs > 0 ? "pb-36 md:pb-24" : ""}`} data-testid="combo-check">
      <div ref={box} className="relative">
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="combo-q">Add a bet by link or words</label>
        <input ref={early} id="combo-q" type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} value={text}
          onPaste={(e) => { const v = e.clipboardData.getData("text").trim(); const own = kismetBet(v), parlay = kismetParlay(v); if (parlay) { e.preventDefault(); setText(v); return void addParlay(v, parseLegsParam(parlay)); } if (own || parseLink(v)) { e.preventDefault(); setText(v); void add(own ?? { link: v }, v); } }} onChange={(e) => { setText(e.target.value); if (!busy) setIncoming(false); }}
          onFocus={() => { if (!busy) setIncoming(false); }} onPointerDown={() => { if (!busy) setIncoming(false); }} placeholder="Search a team, or paste a link"
          className="min-h-14 min-w-0 flex-1 rounded-[18px] border border-border bg-surface px-4 text-[17px] text-text placeholder:text-muted" />
        <button type="submit" disabled={busy} className="min-h-14 rounded-[18px] bg-accent px-6 text-base font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60">Add</button>
      </form>
      {hits.length > 0 && (
        <ul data-testid="combo-hits" className="absolute inset-x-0 top-full z-30 mt-1 flex max-h-96 flex-col gap-1 overflow-auto rounded-card border border-border bg-surface p-1.5 shadow-lg">
          {hits.map((h) => (
            <li key={`${h.id}-${h.side_index}`}>
              <button type="button" onClick={() => void add({ m: h.id, side: h.side_index })}
                className="flex min-h-14 w-full flex-col items-start justify-center rounded-input px-3 py-2 text-left hover:bg-raised">
                <span className="text-[15px] font-semibold">{h.question}</span><span className="text-[13px] text-muted">{h.outcome}{h.pays ? ` · pays ${parlayX(h.pays)}` : ""}</span>
              </button>
            </li>
          ))}
          {!parseLink(text) && moreHits(hits.length) && <li className="px-3 py-2 text-[13px] text-muted">{moreHits(hits.length)}</li>}
        </ul>
      )}
      </div>
      <div className="-my-2.5 min-h-10 text-[13px] text-muted sm:min-h-6" role="status" aria-live="polite" data-testid="combo-note">{busy ? "Looking it up…" : scoring ? "Working out your parlay…" : (
        <>
          {[linkNote, note].filter(Boolean).join(" ")}{(linkNote || note) && missing.length > 0 && " "}
          {missing.length > 0 && <>{missing.length === 1 ? "1 bet in that link didn't load." : `${missing.length} bets in that link didn't load.`} <button type="button" onClick={() => void addParlay("", missing)} className="-my-3 py-3 font-semibold text-accent-hover underline">Try again</button></>}
        </>)}</div>


      {/* Once there is a leg, a link with legs, or the person has started adding, this region holds the height of the legs and a scored result (the sub-line wraps to 36 px once scored, the result
          grows to about 690 px on a phone and 486 on a desktop, with the weakest-leg box: those final sizes are reserved), so adding legs and scoring grow inside
          it and the page below never moves. The result card itself is only as tall as what is in it: the room is blank space under it, not a box (Dec 24:
          with two bets in it was an empty 690 px box). Nothing in the card sits below the answer and stays: the last lines are new ones once it is scored. */}
      {/* room for the bets (112 px each on a phone) and their answer, held before it lands so nothing below moves; a fixed 850 px left 220 blank under two bets (Dec 24) */}
      <div data-combo-pending={loaded ? undefined : ""} style={{ "--n": Math.min(MAX_COMBO_LEGS, Math.max(legs.length + (incoming && legs.length > 0 ? 1 : 0), reserve, 2)) } as React.CSSProperties} className={`flex flex-col gap-5 ${legs.length || reserve || engaged ? "min-h-[calc(var(--n)*112px+450px)] md:min-h-[700px]" : ""} ${loaded || reserve ? "" : "invisible"}`}>
      <ul data-testid="combo-legs"
        className={`flex flex-col gap-2 ${legs.length || reserve ? "min-h-[calc(var(--n)*104px+(var(--n)-1)*8px)] sm:min-h-[calc(var(--n)*70px+(var(--n)-1)*8px)]" : ""}`}>
        {legs.map((l, i) => {
          const b = known.get(l.key);
          return (
            <li key={l.key} data-testid="combo-leg" className="flex min-h-[104px] items-center sm:min-h-[70px] gap-3 rounded-card border border-border bg-surface p-3">
              <div className="min-w-0 flex-1">
                <p className="line-clamp-5 break-words text-[15px] font-semibold leading-5">{l.question}</p>
                {/* a Kalshi bet's line stays on one line once scored; a Polymarket one can wrap to two, whose room is held */}
                <p className={`mt-0.5 text-[12px] text-muted ${l.marketId.startsWith(KALSHI_ID_PREFIX) ? "" : "min-h-9 sm:min-h-4"}`}>{legLine(l, b)}</p>
              </div>
              <button type="button" aria-label={`Remove ${l.question}`} onClick={() => removeLeg(i)} className="min-h-11 min-w-11 rounded-input border border-border text-soft">✕</button>
            </li>
          );
        })}
      </ul>

      <section aria-label="Parlay result" className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 md:p-5">
        {legs.length < MIN_COMBO_LEGS && <p data-testid="combo-msg" className="text-sm text-soft">{legs.length === 0 ? "Add at least two bets to check a parlay." : "Add at least one more bet."}</p>}
        {legs.length < MIN_COMBO_LEGS && <p data-testid="combo-how" className="text-[13px] leading-relaxed text-muted">How it works: every bet has to win, so the chances multiply and so do the payouts.</p>}
        {/* one height for the button block, the numbers that replace it and the "daily check used" box that takes its place on a 429 (181 px on a phone, 100 from 768): with a same-event note below, it cannot move (T-wt3e) */}
        <div data-testid="combo-slot" className={`flex flex-col gap-3 ${!never && (sameNow.length > 0 || sites > 1) ? "min-h-[182px] md:min-h-[112px]" : ""}`}>
        {limit && (
          <div data-testid="check-upgrade" className="flex flex-col items-start gap-3 rounded-input border border-accent-border bg-bg p-4 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-soft">{COMBO_LIMIT_USED}</p>
            <Link href="/pricing" className="inline-flex min-h-11 flex-none items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">See plans</Link>
          </div>
        )}
        {over && !limit && (
          <div data-testid="combo-leg-limit" className="flex flex-col items-start gap-3 rounded-input border border-accent-border bg-bg p-4 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-soft">This parlay has {legs.length} bets. {legLimitText(tier!)} Remove {legs.length - maxLegs} {legs.length - maxLegs === 1 ? "bet" : "bets"} to check it.</p>
            <Link href="/pricing" className="inline-flex min-h-11 flex-none items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">See plans</Link>
          </div>
        )}
        {never && <p data-testid="combo-never" className="text-[15px] font-semibold text-text">This parlay can&apos;t win. Only one of these can happen.</p>}
        {legs.length >= MIN_COMBO_LEGS && !ready && !limit && !over && !never && (
          <div className="flex flex-col items-start gap-2">
            <p data-testid="combo-msg" className="text-sm text-soft">{scoring || auto ? "Working out your parlay…" : "See the payout and the chance they all win."}</p>
            <p data-testid="combo-free-note" className="min-h-10 text-[13px] text-muted sm:min-h-5 [[data-tier=premium]_&]:hidden [[data-tier=pro]_&]:hidden">{me?.tier === "free" ? COMBO_CHECK_FREE_NOTE : ""}</p>
            {!(paid && (auto || scoring)) && <button type="button" data-testid="combo-check-btn" disabled={scoring} onClick={() => void checkNow()} className="min-h-14 w-full rounded-[18px] bg-accent px-4 text-base font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60">Check this parlay</button>}
          </div>
        )}
        {ready && c.error === "no_model" && <p data-testid="combo-msg" className="text-sm text-soft">No model chance for &ldquo;{c.noModel}&rdquo;, so this parlay can&apos;t be scored. Remove that bet.</p>}
        {n && (
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat id="chance" label="Chance all win" value={chancePct(n.chance)} />
              <Stat id="mult" label="Pays" value={parlayX(n.multiplier)} />
              <Stat id="ten" label={`$${PARLAY_STAKE} pays`} value={parlayStakePays(n.multiplier)} />
              {!plain && <Stat id="score" label="Score (of 100)" value={n.score === null ? "—" : String(n.score)} />}
            </dl>
        )}
        </div>
        {/* known from the event ids alone, so it shows as soon as two legs share an event: no check is spent for it. Once scored it also names the weaker of the pair. It follows the "Check this parlay" / numbers slot below, which holds one height
            (T-wt3e), so the note stays put when the result lands */}
        {sameNow.length > 0 && (
          <p data-testid="combo-same-event" className="rounded-input border border-border bg-bg p-3 text-[13px] text-soft">
            Same event ({sameNow.map(cleanEventLine).join(", ")}): {never ? "only one of them can win." : "these bets move together, the combined chance is likely off."} {sameEventAdvice(ready ? combos : legs).join(" ")}
          </p>
        )}
        {sites > 1 && <p data-testid="combo-sites" className="rounded-input border border-border bg-bg p-3 text-[13px] text-soft">Some of these bets are on Kalshi and some on Polymarket. A parlay is placed on one site, so pick them all from the same one.</p>}
        {n && plain && (
          <>
            {gap && <p data-testid="combo-gap" className="text-[13px] leading-relaxed text-text">{gap}</p>}
            <p data-testid="combo-plain" className="text-[13px] leading-relaxed text-muted">Each bet&apos;s chance multiplied together. A Kalshi bet&apos;s chance is its price there, or the sportsbooks&apos; where we have it. No score: that needs our own past results for every bet. Kalshi sets its own price for a parlay, so check the payout there before you bet.</p>
            <details data-testid="combo-why" className="text-[13px] text-muted">
              <summary className="min-h-11 cursor-pointer py-2">Why these numbers?</summary>
              <div className="flex flex-col gap-2 pb-2">
                <p data-testid="combo-why-pays">Pays {combos.map((l) => parlayX(1 / (l.base.ask + l.base.fee))).join(" × ")} = {parlayX(n.multiplier)}: each bet&apos;s payout after its fee, multiplied.</p>
                <p data-testid="combo-why-chance">Chance {combos.map((l) => chancePct(l.base.winProb)).join(" × ")} = {chancePct(n.chance)}.</p>
                <ul className="flex flex-col gap-1">
                  {legs.map((l) => <li key={l.key} data-testid="combo-why-leg"><span className="text-soft">{l.question}:</span> {scored!.legs.get(l.key)?.basis}</li>)}
                </ul>
              </div>
            </details>
          </>
        )}
        {n && !plain && (
          <>
            {/* the answer in plain words; the formula and the gap are under "Why these numbers?" (Dec 24: the first thing under a parlay was a square root) */}
            <p data-testid="combo-lead" className="text-[13px] leading-relaxed text-muted">{c.scoreNote ? `${c.scoreNote}. ` : "The score is about the price: 50 is fair, higher means a better price. "}The chance is each bet&apos;s chance multiplied together, on the careful side.</p>
            {c.drop && dropLeg && c.drop.numbers.score !== null && n.score !== null && c.drop.numbers.score > n.score && (
              <div data-testid="combo-drop" className="flex flex-col gap-2 rounded-input border border-accent-border bg-bg p-3">
                <p className="text-[13px] text-soft">Weakest bet: &ldquo;{dropLeg.question}&rdquo;. Without it: {chancePct(c.drop.numbers.chance)} chance, pays {parlayX(c.drop.numbers.multiplier)}, score {c.drop.numbers.score}.</p>
                <button type="button" onClick={() => removeLeg(c.drop!.index)} className="min-h-11 self-start rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">Drop that bet</button>
              </div>
            )}
            <details data-testid="combo-why" className="text-[13px] text-muted">
              <summary className="min-h-11 cursor-pointer py-2">Why these numbers?</summary>
              <div className="flex flex-col gap-2 pb-2">
                <p data-testid="combo-why-pays">Pays {combos.map((l) => multX(1 / (l.base.ask + l.base.fee))).join(" × ")} = {parlayX(n.multiplier)}: each bet&apos;s payout after its fee, multiplied.</p>
                <p data-testid="combo-why-chance">Chance {combos.map((l) => chancePct(l.base.winProb)).join(" × ")} = {chancePct(n.chance)}.</p>
                <p data-testid="combo-why-cautious">Parlays use each bet&apos;s cautious chance, a little below its card, because small errors multiply.</p>
                <p data-testid="combo-why-gap">Gap after fee: {pts(n.edge)}. That is the chance minus what the parlay costs.</p>
                <p data-testid="combo-formula">{c.scoreNote ? `${c.scoreNote}. ` : ""}{SCORE_FORMULA} For a parlay, the chance is each bet&apos;s chance multiplied together and the sample is that of the bet with the fewest similar past bets. That assumes the bets are independent; bets on the same event aren&apos;t.</p>
                <p data-testid="combo-why-sample">Score sample: the bet with the fewest, about {smallest === null ? "—" : Math.round(smallest).toLocaleString("en-US")} similar past bets.</p>
                <ul className="flex flex-col gap-1">
                  {legs.map((l) => <li key={l.key} data-testid="combo-why-leg"><span className="text-soft">{l.question} ({l.outcome}):</span> {scored!.legs.get(l.key)?.basis}</li>)}
                </ul>
              </div>
            </details>
          </>
        )}
        {/* drawn anew under the answer (key), so the answer growing above moves nothing that was already there */}
        <div key={ready ? "scored" : "waiting"} className="flex flex-col gap-3">
          {legs.length >= MIN_COMBO_LEGS && (
            <div className="flex min-h-11 items-center gap-3">
              <button type="button" onClick={() => void copyLink()} className="min-h-11 rounded-input border border-border px-4 text-sm font-medium text-text hover:border-accent-border">{touch ? "Share link" : "Copy link"}</button>
              <span role="status" data-testid="combo-copied" className="text-[13px] text-accent-softer empty:hidden">{copied}</span>
            </div>
          )}
          {/* the same words for every plan and before the account is known: plan-specific text here changed length when /api/me
              landed and wrapped at 390, which moved the page. The plan's limit shows when it is reached (note, limit box) and on /pricing. */}
          <p className="text-[12px] text-muted">{legs.length < MIN_COMBO_LEGS ? `${MIN_COMBO_LEGS} bets or more. ` : ""}Bet only what you can afford to lose.</p>
        </div>
      </section>
      </div>
      {/* what the Parlay tab says under an empty checker. Never with bets in it: they come back from this tab after the first paint, and would push it down. */}
      {below && legs.length === 0 && !engaged && (loaded || !reserve) && <div className={`flex flex-col gap-4 ${loaded ? "" : "invisible"}`}>{below}</div>}
    </div>
  );
}

function Stat({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div className="rounded-card border border-border bg-bg p-3">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd data-testid={`combo-${id}`} className="mt-1 font-heading text-[22px] font-bold leading-tight">{value}</dd>
    </div>
  );
}
