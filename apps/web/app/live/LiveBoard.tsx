"use client";
// Live board: games in progress, newest start first; each game lists its markets in a neutral order (nothing ranked, no stars). Refreshes
// about every 10 s from /api/live (a small server answer cached for 10 s), and not while the tab is hidden.
import { LinkPending } from "@/components/shell/LinkPending";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RISK_NOTE } from "@/components/trade/RiskNote";
import { LIVE_DOWN, LIVE_EMPTY, LIVE_MORE, LIVE_NEXT, LIVE_REFRESH_MS, liveFigures, type LiveBody, type LiveGame, type NextGame } from "@/lib/live";
import { ClosesLine, useWhen } from "@/components/clock";
import { fetchEnds } from "@/lib/fetchEnds";

/** One request at a time, so one that never answers must end: it froze the prices for good (Dec 24). */
const ANSWER_MS = 12_000;
const STALE_MS = 30_000;

export function LiveBoard({ initial }: { initial?: LiveBody }) {
  const [body, setBody] = useState<LiveBody | undefined>(initial);
  const [locked, setLocked] = useState<"plan" | "signin" | null>(null);
  const busy = useRef(false);
  const lastOk = useRef(Date.now());
  const [late, setLate] = useState(false);   // no new prices for STALE_MS: the ones on the page are not "right now" any more

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await fetchEnds("/api/live", { cache: "no-store", headers: { accept: "application/json" } }, ANSWER_MS);
      // 401: the sign-in ended with the page open. It read "Live bets are on Pro. See plans", to people who pay for Pro (Dec 29)
      if (res.status === 401 || res.status === 403) return setLocked(res.status === 401 ? "signin" : "plan");
      if (!res.ok) return;
      const next = (await res.json()) as LiveBody;
      setLocked(null);
      // our server answered but Kalshi didn't: the same as no answer. One such poll took every game off the page for 10 seconds and the reader lost their place (Jan 1)
      if (next.unavailable) return setBody((was) => (was?.games.length ? was : next));
      setBody(next);
      lastOk.current = Date.now();
    } catch { /* keep the last prices; the next poll tries again */ } finally { busy.current = false; setLate(Date.now() - lastOk.current > STALE_MS); }
  }, []);

  useEffect(() => {
    if (!initial) void load();
    const id = setInterval(() => { if (!document.hidden) void load(); }, LIVE_REFRESH_MS);
    const onShow = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onShow); };
  }, [initial, load]);

  if (locked === "signin") {
    return (
      <div data-testid="live-signed-out" role="status" className="flex flex-col items-start gap-3 rounded-[18px] border border-border bg-surface p-4">
        <p className="text-[17px] font-semibold text-text">You&apos;re signed out</p>
        <p className="text-[15px] text-muted">Log in to see the live prices again.</p>
        <Link href="/login?next=%2Flive&ended=1" className="inline-flex min-h-11 items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">Log in<LinkPending late /></Link>
      </div>
    );
  }
  if (locked) {
    return (
      <div data-testid="live-upgrade" className="flex flex-col items-start gap-3 rounded-[18px] border border-border bg-surface p-4">
        <p className="text-[17px] font-semibold text-text">Live bets are on Pro</p>
        <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">See plans<LinkPending late /></Link>
      </div>
    );
  }
  // no answers for a while: "no games in progress" is not known any more either (Dec 25)
  if (!body || (late && !body.games.length)) return late ? <p role="status" className="text-[15px] text-muted">Couldn&apos;t get the live prices. Trying again.</p> : <p aria-busy="true" className="text-[15px] text-muted">Loading live prices…</p>;
  if (body.unavailable) return <p data-testid="live-down" className="text-[15px] text-muted">{LIVE_DOWN}</p>;
  if (!body.games.length) {
    return (
      <div className="grid grid-cols-1 gap-4">
        <p data-testid="live-empty" className="text-[15px] text-muted">{LIVE_EMPTY}</p>
        {!!body.next?.length && (
          <section data-testid="live-next" aria-labelledby="live-next-h" className="rounded-[18px] border border-border bg-surface px-4 py-2">
            <h2 id="live-next-h" className="pt-2 text-[17px] font-semibold text-text">{LIVE_NEXT}</h2>
            <ul>{body.next.map((g) => <Next key={g.key} g={g} />)}</ul>
          </section>
        )}
      </div>
    );
  }
  return (
    <div data-testid="live-games" className="grid grid-cols-1 gap-4">
      {late && <p role="status" data-testid="live-late" className="text-[15px] text-warning">These prices may be out of date. Trying to get new ones.</p>}
      {body.games.map((g) => <Game key={g.key} g={g} />)}
      {body.more && <p data-testid="live-more" className="text-[13px] text-muted">{LIVE_MORE}</p>}
    </div>
  );
}

/** A game that has not started: its bets are in All bets. */
function Next({ g }: { g: NextGame }) {
  const when = useWhen(g.startsAt);
  return (
    <li className="border-t border-border first:border-t-0">
      <Link href={`/markets?q=${encodeURIComponent(g.title)}`} className="flex min-h-11 items-center gap-3 rounded-input py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="break-words text-[15px] font-semibold text-text">{g.title}<LinkPending late /></span>
          <span className="text-[13px] text-muted">{when.game} · <ClosesLine at={g.startsAt} start /></span>
        </div>
        <span aria-hidden="true" className="text-xl leading-none text-muted">›</span>
      </Link>
    </li>
  );
}

function Game({ g }: { g: LiveGame }) {
  return (
    <section data-testid="live-game" data-game={g.key} aria-labelledby={`g-${g.key}`} className="flex min-w-0 flex-col gap-3 rounded-[18px] border border-border bg-surface p-4">
      <h2 id={`g-${g.key}`} className="break-words text-[17px] font-semibold leading-snug text-text">{g.title}</h2>
      <ul className="grid grid-cols-1 gap-3">
        {g.lines.map((l) => {
          const f = liveFigures(l.ask, l.fee_mult);
          return (
            <li key={l.ticker} data-testid="live-line" data-ticker={l.ticker} className="flex min-w-0 flex-col gap-1.5 border-t border-border pt-3 first:border-t-0 first:pt-0">
              <p data-slot="title" className="break-words text-[15px] font-semibold text-text">{l.title}</p>
              <p className="text-[15px] text-soft"><span data-slot="price">{f.price}</span> · <span data-slot="pays" className="font-bold text-accent">{f.pays}</span></p>
              <a data-venue="kalshi" data-testid="venue-button" href={l.url} target="_blank" rel="noopener noreferrer"
                className="inline-flex min-h-11 w-fit items-center justify-center rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                Bet on Kalshi
              </a>
            </li>
          );
        })}
      </ul>
      <p data-testid="risk-note" className="text-xs text-muted">{RISK_NOTE}</p>
    </section>
  );
}
