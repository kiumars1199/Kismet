"use client";
// Search on the Parlay page (Marc, Dec 24): type a team or game, tap + Add. Results replace the list under the box, grouped by game.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SignedOutNote, isSignedOut } from "@/components/auth/SignedOutNote";
import { useEarlyText } from "@/lib/earlyText";
import { useDay } from "@/components/screener/KalshiDay";
import { RISK_NOTE } from "@/components/trade/RiskNote";
import { allOnKalshi, KALSHI_CHANCES, legChance } from "@/lib/combos";
import type { ParlayBet } from "@/lib/data/parlayBets";
import { isOffline, useBackOnline } from "@/lib/online";
import { legPaysText } from "@/lib/parlay";
import type { ParlaySearchResponse } from "@/app/api/parlay/search/route";
import { fetchEnds } from "@/lib/fetchEnds";

type State = ({ q: string } & ParlaySearchResponse) | { q: string; failed: true; out: boolean } | null;

/** `site`: where the parlay's bets already are (none yet: Kalshi first). */
export function useParlaySearch(site: "kalshi" | "polymarket") {
  const [text, setText] = useState("");
  const [res, setRes] = useState<State>(null);
  const [seen, setSeen] = useState<ParlayBet[]>([]);   // everything found so far: a picked bet keeps its title and game after the search is cleared
  const [again, setAgain] = useState(0);
  const q = text.trim().replace(/\s+/g, " ").slice(0, 80);
  const on = q.length >= 2;
  useEffect(() => {
    if (!on) return setRes(null);
    const ac = new AbortController();
    const t = setTimeout(() => {
      fetchEnds(`/api/parlay/search?${new URLSearchParams({ q, site })}`, { signal: ac.signal })
        .then((r) => (r.ok ? (r.json() as Promise<ParlaySearchResponse>) : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(({ bets, why }) => {
          setRes({ q, bets, why });
          setSeen((old) => [...new Map([...old, ...bets].map((b) => [b.leg.market_id + b.leg.side_index, b])).values()].slice(-400));
        })
        .catch((e) => { if (!ac.signal.aborted) setRes({ q, failed: true, out: isSignedOut(e?.message) }); });
    }, 150);
    return () => { clearTimeout(t); ac.abort(); };
  }, [q, on, again, site]);
  const retry = () => setAgain((n) => n + 1);
  useBackOnline(on && !!res && "failed" in res && !res.out, retry);
  return { text, setText, clear: () => setText(""), q, on, res, seen, retry };
}

function Row({ b, title, added, onToggle, reason }: { b: ParlayBet; title: string; added: boolean; onToggle: () => void; reason: string | null }) {
  return (
    <li data-testid="parlay-found" className="border-t border-border py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-[16px] font-semibold leading-snug text-text">{title}</p>
          <p className="text-[14px] text-soft">{legChance(b.leg)} chance · pays <span className="font-bold text-accent">{legPaysText(b.leg)}</span></p>
        </div>
        <button type="button" data-testid="parlay-add" aria-pressed={added} aria-label={`${added ? "Added" : "Add"}: ${b.title}`} onClick={onToggle}
          className={`inline-flex min-h-11 min-w-[96px] flex-none items-center justify-center rounded-xl px-4 text-sm font-semibold ${added ? "border border-accent bg-accent/12 text-accent" : "bg-accent text-on-accent hover:bg-accent-hover"}`}>
          {added ? "Added ✓" : "+ Add"}
        </button>
      </div>
      {reason && <p role="alert" className="mt-1 text-[13px] text-warning">{reason}</p>}
    </li>
  );
}

/** "Sacramento at Denver: Denver to win" is under "Sacramento at Denver": the row says the rest. */
const gameName = (b: ParlayBet) => (/^(.+?): /.exec(b.title)?.[1] ?? (b.leg.event.replace(/ - more markets$/i, "").split(": ")[0] || b.title));
function Game({ bets, alone, isAdded, onToggle, notice }: { bets: ParlayBet[]; alone: boolean } & Pick<Props, "isAdded" | "onToggle" | "notice">) {
  const first = bets[0]!, name = gameName(first), day = useDay(first.undated ? null : first.closes_at);
  return (
    <li data-testid="parlay-game" className="rounded-[18px] border border-border bg-surface px-4 pb-1 pt-3.5">
      <h3 className="break-words text-[15px] font-semibold text-soft">{name}</h3>
      <p className="mb-2 text-xs text-muted">{first.sport}{day && <> · {day}</>} · {first.kalshi ? "Kalshi" : "Polymarket"}</p>
      <ul>
        {bets.map((b) => (
          <Row key={b.leg.market_id + b.leg.side_index} b={b} title={(b.title.startsWith(`${name}: `) ? b.title.slice(name.length + 2).replace(/^./, (c) => c.toUpperCase()) : b.title).replace(/ \((?:.+ )?vs .+\)$/, "")} added={isAdded(b)} onToggle={() => onToggle(b)}
            reason={notice?.id === b.leg.market_id && notice.side === b.leg.side_index ? notice.text : null} />
        ))}
      </ul>
      {/* "super bowl" listed 8 of the 18 teams and nothing said there were more (Dec 30). Not under each of eight games ("nba") */}
      {alone && first.more && <p data-testid="parlay-more" className="border-t border-border py-2.5 text-[13px] text-soft">These are the first {bets.length}. To find another, add its name to your search.</p>}
      <p className="border-t border-border pt-2.5 text-xs text-muted">{RISK_NOTE}</p>
      <details className="text-[13px] text-muted">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-accent [&::-webkit-details-marker]:hidden">Where do these numbers come from?</summary>
        <p className="pb-2">{allOnKalshi(bets.map((b) => b.leg)) ? KALSHI_CHANCES : "The chance is our cautious estimate for that bet, a little under its single-bet card, because small errors multiply in a parlay."} The payout is after the fee. One bet per game, so the results don&apos;t move together.</p>
      </details>
    </li>
  );
}

interface Props { search: ReturnType<typeof useParlaySearch>; isAdded: (b: ParlayBet) => boolean; onToggle: (b: ParlayBet) => void; notice: { id: string; side: number; text: string } | null }
export function ParlaySearch({ search, isAdded, onToggle, notice }: Props) {
  const { text, setText, clear, q, on, res, retry } = search;
  const input = useRef<HTMLInputElement>(null);
  useEarlyText(input, setText);
  const bets = res && "bets" in res ? res.bets : null;   // the last answer stays while the next one loads
  const games = new Map<string, ParlayBet[]>();
  for (const b of bets ?? []) games.set(b.game, [...(games.get(b.game) ?? []), b]);
  const fresh = res?.q === q, why = res && "bets" in res ? res.why : undefined;
  return (
    <div className="grid grid-cols-1 gap-3">
      <form role="search" aria-label="Search bets to add" onSubmit={(e) => { e.preventDefault(); input.current?.blur(); }} className="relative">
        <svg className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.8-3.8" /></svg>
        <input ref={input} type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={80} value={text} onChange={(e) => setText(e.target.value)}
          aria-label="Search a team or game to add" placeholder="Search a team or game"
          className="h-14 w-full rounded-[18px] border border-border bg-input pl-12 pr-14 text-[17px] text-text placeholder:text-muted focus:border-accent focus:outline-none [&::-webkit-search-cancel-button]:hidden" />
        {text && (
          <button type="button" aria-label="Clear search" onClick={() => { clear(); input.current?.focus(); }} className="absolute right-1.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:text-text">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        )}
      </form>
      {on && (
        <div aria-busy={!fresh} data-testid="parlay-results" className="grid min-h-[50dvh] grid-cols-1 content-start gap-3">
          <p role="status" className="sr-only">{fresh && bets ? `${games.size} ${games.size === 1 ? "game" : "games"} found` : ""}</p>
          {res && "failed" in res && res.out ? <SignedOutNote /> : res && "failed" in res ? (
            <div role="alert" className="flex flex-col items-start gap-3 text-[15px] text-muted">
              <p>{isOffline() ? "You're offline. Your search will run as soon as you're connected again." : "Couldn't search. Check your connection and try again."}</p>
              <button type="button" onClick={retry} className="min-h-11 rounded-input bg-accent px-4 font-semibold text-on-accent">Try again</button>
            </div>
          ) : games.size > 0 ? (
            <>
            {why === "next" && <p data-testid="parlay-next-games" className="text-[15px] text-soft">No open games match “{res!.q}”. These are the next ones.</p>}
            <ul aria-label="Bets found" className="grid grid-cols-1 gap-3">
              {[...games].map(([key, list]) => <Game key={key} bets={list} alone={games.size === 1} isAdded={isAdded} onToggle={onToggle} notice={notice} />)}
            </ul>
            </>
          ) : fresh && why === "other" ? (
            <div data-testid="parlay-not-sports" className="flex flex-col items-start gap-1 text-[15px] text-muted">
              <p>This search finds sports bets. For a parlay with other bets, use <Link prefetch={false} href="/check/combo" className="font-medium text-accent underline underline-offset-4">Check a parlay</Link>.</p>
              <Link prefetch={false} href={`/markets?q=${encodeURIComponent(q)}`} className="inline-flex min-h-11 items-center font-medium text-accent">See the open bets for “{q}”</Link>
            </div>
          ) : fresh ? (
            <p data-testid="parlay-no-match" className="text-[15px] text-muted">No open games match “{q}”. Try a team&apos;s name, like “Lakers”.</p>
          ) : <p className="text-[15px] text-muted">Searching…</p>}
        </div>
      )}
    </div>
  );
}
