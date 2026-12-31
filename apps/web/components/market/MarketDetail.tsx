"use client";

// Market detail (F-04): drawer body and the shareable /m/[id] page. Live price check from /api/book every 5 s.
import { copyText } from "@/lib/copyText";
import { LinkPending } from "@/components/shell/LinkPending";
import { numberChars, typedNumber } from "@/lib/check/price";
import { SignedOutNote, isSignedOut } from "@/components/auth/SignedOutNote";
import { checkHref } from "@/lib/check/href";
import { isOffline, useBackOnline } from "@/lib/online";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { softNav } from "@/lib/softNav";
import { useEffect, useRef, useState } from "react";
import { fetchBook, fetchMarket, type BookResponse, type MarketResponse } from "@/lib/api";
import { useWhen } from "./When";
import { winsPhrase, ago, cleanEventLine, basis, edge, money, pct, points, price, sideEdge, formatCount, LONG_SHOT_LINE } from "@/lib/format";
import { betFigures, betQuote, PTS_HELP, RETURN_HELP_ONE, RETURN_LABEL_LONG } from "@/lib/betFigures";
import { useProfile } from "@/lib/repo/hooks";
import { useEntitlements } from "@/lib/entitlements";
import type { Execution, Side, StoreMarket } from "@/lib/types";
import { ShareSheet } from "@/components/share/ShareSheet";
import { WatchStar } from "@/components/watch/WatchStar";
import { DrawerExtras, DrawerHistory, DrawerVenues } from "./DrawerExtras";
import { sideHasEdge } from "@/lib/data/edge";
import { chanceOf } from "@/lib/ice-home";
import { BestPriceBlock, HowToPlace, IceHero, PriceToday, RatedCard } from "./IceDetail";
import { Why } from "./card/Why";
import { LogBetButton } from "@/components/journal/LogBetButton";
// Recharts (~390 KB) loads only when a drawer opens, not with Best bets; the placeholder keeps the chart's height.
const CurveChart = dynamic(() => import("./CurveChart").then((m) => m.CurveChart), { ssr: false, loading: () => <div className="h-[236px]" /> });
import { InfoTip, OddsBars, Skeleton, Val } from "./bits";
import { VERDICT_LABEL, VERDICT_TONE, basisWords, beforeClose, chanceTone, plainBasis, returnTone, topicLabel } from "./labels";
import { LowerConfidenceTip, TierNote } from "./TierNote";
import { AddToCombo } from "@/components/combo/AddToCombo";
import { drawerHref } from "./drawer";
import { TradeButton, VenueLink } from "@/components/trade/TradeButton";
import { VenueButton, primaryVenue } from "@/components/trade/VenueButton";
import { INTL_ONLY, NOT_FOR_US, STAKE, US_SMALL_PRINT, intlNote, plainTitle, sideLabel, usOtherSide } from "@/lib/card";
import { Count } from "@/components/kit";
import { ProofLine } from "@/components/results/ProofLine";

const card = "rounded-inner border border-border bg-raised p-4";
const LEVEL = { all: "all markets", cat: "category", niche: "niche", nmt: "niche + type" } as const;

/** Loads the market (unless given) and renders the detail. `onClose` = drawer mode. */
/** reserve: which late-arriving action buttons this user will get (decided on the server by the /m page), so the row keeps their slots. */
export interface ActionReserve { trade: boolean; combo: boolean }
const NO_RESERVE: ActionReserve = { trade: false, combo: false };
export function MarketDetail({ id, side, initial, onClose, reserve = NO_RESERVE }: { id: string; side?: 0 | 1; initial?: MarketResponse; onClose?: () => void; reserve?: ActionReserve }) {
  const [res, setRes] = useState<{ id: string; data?: MarketResponse; error?: boolean; gone?: boolean; out?: boolean }>(initial ? { id, data: initial } : { id: "" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (initial && initial.market.id === id) return;
    const ac = new AbortController();
    setRes({ id });
    fetchMarket(id, { signal: ac.signal }, true)
      .then((data) => setRes({ id, data }))
      .catch((e) => !ac.signal.aborted && setRes({ id, error: true, gone: /HTTP 404$/.test(String(e?.message)), out: isSignedOut(e?.message) }));
    return () => ac.abort();
  }, [id, initial, retry]);

  const data = res.id === id ? res.data : undefined;
  const failed = res.id === id && !!res.error;
  useBackOnline(failed && !res.gone && !res.out, () => setRetry((n) => n + 1));
  if (failed && res.out) return <Frame onClose={onClose}><SignedOutNote /></Frame>;
  // an old alert or link: the bet has left the list. It said to check the connection and try again, which could never help (Dec 25)
  if (failed && res.gone)
    return (
      <Frame onClose={onClose}>
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="font-semibold">This bet is no longer on Kismet.</p>
          <p className="text-sm text-muted">It has most likely closed. If you logged it, you&apos;ll find it in My bets.</p>
          <div className="flex gap-2">
            <Link href="/" className="flex min-h-11 items-center rounded-input bg-accent px-4 font-semibold text-on-accent">See today&apos;s bets<LinkPending late /></Link>
            <Link href="/bets" className="flex min-h-11 items-center rounded-input border border-border px-4">My bets<LinkPending late /></Link>
          </div>
        </div>
      </Frame>
    );
  if (failed)
    return (
      <Frame onClose={onClose}>
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="font-semibold">{isOffline() ? "You're offline." : <>Couldn&apos;t load this bet.</>}</p>
          <p className="text-sm text-muted">{isOffline() ? "It will load as soon as you're connected again." : "Check your connection and try again."}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setRetry((n) => n + 1)} className="min-h-11 rounded-input bg-accent px-4 font-semibold text-on-accent">Try again</button>
            <Link href="/status" className="flex min-h-11 items-center rounded-input border border-border px-4">Data status<LinkPending late /></Link>
          </div>
        </div>
      </Frame>
    );
  if (!data)
    return (
      <Frame onClose={onClose}>
        <div aria-busy="true" aria-label="Loading market" className="flex flex-col gap-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-14" />
          <Skeleton className="h-36 rounded-inner" />
          <Skeleton className="h-40 rounded-inner" />
          <Skeleton className="h-48 rounded-inner" />
        </div>
      </Frame>
    );
  return <Detail data={data} side={side} onClose={onClose} reserve={reserve} />;
}

function Frame({ onClose, children, title }: { onClose?: () => void; children: React.ReactNode; title?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      {onClose && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">{title}</div>
          <button type="button" onClick={onClose} aria-label="Close" data-autofocus className="flex size-11 flex-none items-center justify-center rounded-input bg-muted-bg text-muted hover:text-text">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}
      {!onClose && title}
      {children}
    </div>
  );
}

type Live = { book?: BookResponse; error?: boolean };
export function useLiveBook(m: StoreMarket, s: Side, stake?: number, on = true): Live {
  const [live, setLive] = useState<Live>({});
  useEffect(() => {
    setLive({});
    if (!on) return;
    let stop = false, busy = false;   // one at a time: on a slow line five were on their way at once, and an older price could land on a newer one (Dec 25)
    const ac = new AbortController();
    const load = () => {
      if (busy) return;
      busy = true;
      return fetchBook({ token: m.tokens[s.side_index], q: s.win_prob, cat: m.category, stake }, { signal: ac.signal })
        .then((book) => !stop && setLive({ book }))
        .catch(() => !stop && !ac.signal.aborted && setLive((l) => ({ book: l.book, error: true })))
        .finally(() => { busy = false; });
    };
    void load();
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 5000);
    return () => {
      stop = true;
      ac.abort();
      clearInterval(t);
    };
  }, [m.tokens, m.category, s.side_index, s.win_prob, stake, on]);
  return live;
}

/** Has the bet's time passed? By the server's clock when the answer came, then counted down here, so a page left open changes at kick-off too. */
export function useOver(data: Pick<MarketResponse, "open_s">): boolean {
  const left = data.open_s;
  const [passed, setPassed] = useState<unknown>(null);
  useEffect(() => {
    if (left === undefined || left <= 0 || left > 86_400) return;   // setTimeout can't hold a month; a day is longer than any page stays open
    const t = setTimeout(() => setPassed(data), left * 1000);
    return () => clearTimeout(t);
  }, [data, left]);
  return passed === data || (left !== undefined && left <= 0);
}

/** Dec 23: between a game's start and the next scan its page kept the pre-game chance as a "gap" on the price, and the Bet button. */
function OverDetail({ m, s, title, onClose }: { m: StoreMarket; s: Side; title: React.ReactNode; onClose?: () => void }) {
  return (
    <Frame onClose={onClose} title={title}>
      <p data-testid="bet-over" className="rounded-xl border border-border px-3 py-2.5 text-[15px] text-text">
        {m.category === "sports" ? "This game has started. Kismet lists bets before the game only." : "This bet has closed."}
      </p>
      <PriceToday m={m} s={s} nonPick />
      <Link href="/" className="inline-flex min-h-11 items-center justify-center rounded-input border border-border px-4 text-[15px] font-semibold text-text hover:bg-raised">See today&apos;s bets<LinkPending late /></Link>
    </Frame>
  );
}

function Detail({ data, side: sideParam, onClose, reserve }: { data: MarketResponse; side?: 0 | 1; onClose?: () => void; reserve: ActionReserve }) {
  const m = data.market;
  const over = useOver(data);
  const when = useWhen(m.closes_at);
  const s = m.sides.find((x) => x.side_index === sideParam) ?? m.best;
  const other = m.sides.find((x) => x !== s);
  const pick = sideHasEdge(m, s);   // a Best bet (tier best, price check passed, its best side): only a pick gets a value, edge or return
  const profile = useProfile();
  const pro = profile.numbers_mode === "pro";
  const ent = useEntitlements();
  const free = ent.known && ent.tier === "free";   // the Free plan limits this drawer: say so, with a way up (QA-A #40: never on the guess before /api/me answers)
  // P9: say how many exact looks are left today instead of restating the rule (the server counts them: reveals_left)
  const looks = ent.quota("flags_revealed");
  const left = data.reveals_left;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [stake, setStake] = useState<number | undefined>();
  // Everything the live price feeds sits inside "More numbers". It was asked for every 5 s all the same, opened or not, also for a game that
  // was over (Dec 25): on a phone that is data and battery for nothing. Its words are on the page from the start; the live price, the chart and the bet size come when it is opened.
  const [opened, setOpened] = useState(false), [moreOpen, setMoreOpen] = useState(false);
  const more = useRef<HTMLDetailsElement>(null);
  // opened before the page's code had loaded (it opens without any): the browser said so to nobody, and the chart, live price and bet size never came (Dec 29)
  useEffect(() => { if (more.current?.open) { setMoreOpen(true); setOpened(true); } }, []);
  const live = useLiveBook(m, s, stake, moreOpen && !over);

  // live check; scan-time fallback only for the side it was computed for
  const scanX = s.side_index === m.best.side_index ? m.execution : undefined;
  const liveX = live.book && live.book.book_ok ? (live.book as Execution & { warning?: string }) : undefined;
  const x: Execution | undefined = liveX ?? (live.book ? undefined : scanX);
  const bookState = live.book && !live.book.book_ok ? live.book.verdict : undefined;
  // T-289: the headline's figures come from the same helper as the cards, at the live price once the book answers
  // QA-B #37/#54: the card's price (the US price on a US card; the live international book only moves an international
  // card), its one payout (after the fee) and the cards' $10 stake, so headline, card and "If you bet" box agree
  const f = betFigures(s, { market: m, ask: liveX?.best_ask, fee: liveX?.fee_at_ask ?? undefined, stake: STAKE });
  const c = f.chance;

  const pickSide = (i: 0 | 1) => (onClose ? softNav(pathname + drawerHref(m.id, i, params), { replace: true }) : router.replace(`${pathname}?side=${i}`, { scroll: false }));
  const H = onClose ? "h2" : "h1";

  const title = (
        <div>
          {/* page mode (no onClose): the breadcrumbs above already name the topic and the game */}
          <div className="text-xs text-muted">{onClose && <>{topicLabel(m)} · </>}<span title={when.full} suppressHydrationWarning>{when.game}</span> · <span suppressHydrationWarning>{over && m.category === "sports" ? "Started" : when.closes}</span></div>
          <H className="mt-1.5 font-[family-name:var(--font-inter-tight),Inter,sans-serif] text-[26px] font-extrabold leading-tight tracking-[-0.01em]" title={m.question} data-question={m.question}>{plainTitle(m, s)}</H>
          <p data-testid="detail-side" className="mt-0.5 text-[15px] text-muted">{sideLabel(s)}</p>
          {/* a 44 px target (Gate 2): 13 px of padding above and below, cancelled by the same negative margins (mt-1 kept), so the line sits where it did */}
          {onClose && m.event !== m.question && <Link href={`/event/${m.event_id}`} data-testid="detail-event" className="-mb-[13px] -mt-[9px] inline-block py-[13px] text-[13px] text-accent-hover hover:text-accent-soft">{cleanEventLine(m.event)}<LinkPending late /></Link>}
        </div>
  );
  if (over) return <OverDetail m={m} s={s} title={title} onClose={onClose} />;

  return (
    <Frame onClose={onClose} title={title}>
      <IceHero m={m} s={s} nonPick={!pick} />
      <BestPriceBlock m={m} s={s} />
      <PriceToday m={m} s={s} nonPick={!pick} />
      <Why r={{ market: m as StoreMarket, side: s }} open nonPick={!pick} />
      {pick && <RatedCard />}
      <HowToPlace m={m} s={s} nonPick={!pick} />
      <Actions m={m} s={s} reserve={reserve} />
      <LogBetButton market={m} side={s} className="w-full" />

      {/* Every number's basis one tap away (CLAUDE.md rule 3): the pro sections of the old drawer live here */}
      <details ref={more} data-testid="more-numbers" className="group flex flex-col gap-4" onToggle={(e) => { if (e.target !== e.currentTarget) return; setMoreOpen(e.currentTarget.open); if (e.currentTarget.open) setOpened(true); }}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-[14px] border border-border px-4 text-[15px] font-semibold text-text hover:bg-raised">
          More numbers
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="transition-transform group-open:rotate-180"><path d="m6 9 6 6 6-6" /></svg>
        </summary>
        <div className="mt-4 flex flex-col gap-4">
      <TrackRecord data={data} />
      {opened && <DrawerHistory market={m} side={s.side_index as 0 | 1} />}
      <DrawerVenues market={m} />

      {/* Gate 2: a bet that isn't a pick (a closest game) gets no value, edge or return headline; only its chance and price, above */}
      {pick ? (
      <section aria-label="Headline" className="rounded-inner border border-accent-border bg-accent-bg p-[18px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <LiveBet s={s} pays={f.pays} ask={f.quote.venue === "us" ? undefined : liveX?.best_ask} />
            {m.tier === "edge" && <LowerConfidenceTip />}
          </div>
          <p data-testid="one-bet" className="mt-2 font-heading text-[26px] font-bold leading-tight text-text" title={plainBasis(m, s)}>
            <span title={f.feeHelp}>Pays {f.pays}</span> <span className="font-sans text-base font-medium text-accent-soft">after the fee · <span className="whitespace-nowrap" title={`Won ${f.winPct} of the time in similar past bets`}>{winsPhrase(f.wins)}</span></span>
          </p>
          <p data-testid="verdict" className={`text-[13px] ${f.verdict.tone === "up" ? "text-accent-softer" : VERDICT_TONE[f.verdict.tone]}`}>{f.verdict.text} <span className="font-semibold" title={PTS_HELP}>({f.pts})</span></p>
          {s.win_prob < 0.25 && <p data-testid="long-shot-line" className="mt-2 text-[13px] leading-relaxed text-text">{f.verdict.tone === "up" ? LONG_SHOT_LINE : "Most of the time this loses."}</p>}
          <div className="mt-2 flex items-baseline gap-2.5">
            <div data-testid="bet-return" className={`font-heading text-[30px] font-bold leading-none tracking-tight ${(f.ret.roi ?? 0) >= 0 ? "text-accent-soft" : "text-negative"}`} title={f.quote.math ?? basis(m, s)}>
              {f.ret.text}
            </div>
            <div className="flex items-center gap-1 text-[13px] text-accent-soft">
              {RETURN_LABEL_LONG}{pro && <span className="text-accent-softer">· gap {sideEdge(s)} per share</span>}<InfoTip text={RETURN_HELP_ONE} className="text-accent-softer" />
            </div>
          </div>
          <p className={`mt-1.5 text-[13px] ${chanceTone(c)}`}>{c ?? ""}{c && " · "}<span data-testid="payout" className="text-accent-soft" title={f.feeHelp}>Bet {f.stakeText} → get {f.payoutText} back if it wins</span></p>
          {m.tier === "edge" && <TierNote s={s} className="mt-1.5 !text-accent-soft" />}
          {free && (
            <p data-testid="upgrade-note" className="mt-3 border-t border-accent-border pt-3 text-[13px] text-accent-softer">
              {s.ranges
                ? left === 0
                  ? `You've used today's ${looks} exact looks, so this shows ranges. Pro shows exact numbers and the full price check on every bet.`
                  : "Free shows ranges. Exact numbers and the full price check are on Pro."
                : left !== undefined
                  ? `Exact numbers on this bet. Free has ${left} of ${looks} exact looks left today; Pro shows them on every bet.`
                  : `Free shows exact numbers on ${looks} bets a day. Pro shows them on every bet.`}{" "}
              <Link href="/pricing" className="-my-3 inline-flex min-h-11 min-w-11 items-center font-semibold text-accent-soft underline underline-offset-4 hover:text-accent">See plans<LinkPending late /></Link>
            </p>
          )}
        </section>
      ) : <p data-testid="not-a-pick" className="text-[13px] text-muted">We don&apos;t rate this bet or estimate a return: the chance above is what the price or sharp sportsbooks say, not a promise.{chanceOf(m, s).p < 0.25 && <span data-testid="long-shot-line" className="mt-1 block text-text">Most of the time this loses.</span>}</p>}

      {other && (
        <div role="group" aria-label="Both sides" className="grid grid-cols-2 gap-2">
          {[...m.sides].map((x) => {
            const on = x === s;
            const xq = betQuote(m, x);   // the same payout and return the card would show for this side
            return (
              <button key={x.side_index} type="button" aria-pressed={on} onClick={() => pickSide(x.side_index)}
                className={`flex min-h-11 flex-col rounded-input border p-3 text-left ${on ? "border-accent-border bg-accent-bg/60" : "border-border bg-raised hover:border-accent-border"}`}>
                <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                  <span className="min-w-0 break-words font-semibold leading-snug sm:truncate">{x.outcome}</span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums">pays {xq.paysText ?? "—"}</span>
                </div>
                <div className="mt-1 flex flex-wrap justify-between gap-x-2 whitespace-nowrap text-xs text-muted">
                  <span title={plainBasis(m, x)}>won {pct(x.win_prob)} before</span>
                  {/* docs/17 fix 11: no scary negative return on the other side; just say so */}
                  {x.ranges || (xq.roi ?? 0) >= 0
                    ? <span className={returnTone(xq.roi)}>{xq.retText}</span>
                    : <span>Priced above our chance</span>}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <section className={card} aria-labelledby="why">
        <h2 id="why" className="mb-3 font-sans text-sm font-semibold">{f.verdict.tone === "up" ? "Why it's a good price" : "How the price compares"}</h2>
        <OddsBars big market={s.ask} won={s.win_prob} labels={["Market's odds", "How often similar bets won"]} basis={plainBasis(m, s)} />
        <p className="mt-3 text-[13px] leading-relaxed text-soft">
          Based on <Count n={s.model_events} /> past events in {basisWords(m, s)}, priced {beforeClose(m.horizon_h)} before closing. Bets like this priced at {price(s.ask)} won {pct(s.win_prob)} of the time
          {s.win_prob_low > 0 ? `; a cautious estimate is ${pct(s.win_prob_low)}` : ""}.
        </p>
        {data.curve && <div className="mt-3"><CurveChart curve={data.curve} ask={s.ask} winProb={s.win_prob} /></div>}
      </section>

      <StakeSection x={x} live={!!liveX} fetchedAt={live.book?.fetched_at} error={live.error} bookState={bookState} scanAt={scanX && !liveX ? true : false} onStake={setStake} stake={stake} />

      <Warnings m={m} s={s} x={x} />

      <details className={`${card} text-[13px] text-soft`}>
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-text">Details for pros</summary>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-xs">
          {([
            ["Ask", price(x?.best_ask ?? s.ask)], ["Mid", price(x?.book_mid ?? s.mid)],
            ["Spread", price(x?.spread ?? m.spread)], ["Fee", price(x?.fee_at_ask ?? s.fee)],
            ["Gap after fee", edge(x?.net_edge ?? s.edge)], ["Cautious gap", edge(s.edge_low)],
            ["Gap kept after spread", pct(x?.retention)], ["Win chance range", `${pct(s.win_prob_low)}–${pct(s.win_prob)}`],
            ["Model level", LEVEL[s.model_level] ?? s.model_level], ["Samples", `${formatCount(s.model_neff)} eff. · ${formatCount(s.model_events)} events`],
          ] as const).map(([k, v]) => (
            <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="m-0 text-right"><Val v={v} /></dd></div>
          ))}
        </dl>
        {x && x.limit_price != null && x.limit_edge != null && x.limit_price > 0 && (
          <p className="mt-3 leading-relaxed">Prefer a limit order? At {price(x.limit_price)} the gap would be {edge(x.limit_edge)} per share, but it may not fill.</p>
        )}
        <p className="mt-2 text-xs text-muted">{basis(m, s)}</p>
      </details>

      <DrawerExtras market={m} side={s.side_index} opened={opened} />

      {data.event_markets.length > 0 && (
        <section aria-labelledby="others">
          <h2 id="others" className="mb-2 font-sans text-sm font-semibold">Other bets in this event</h2>
          <ul className="flex flex-col">
            {data.event_markets.slice(0, 8).map((o) => (
              <li key={o.id}>
                <Link href={onClose ? drawerHref(o.id, undefined, params) : `/m/${o.id}`} replace={!!onClose} scroll={!onClose}
                  className="flex min-h-11 items-center justify-between gap-3 border-t border-border py-2 text-[13px] hover:text-accent-hover">
                  <span className="line-clamp-3">{plainTitle(o, o.best)}</span>
                  <span className={`flex-none tabular-nums ${returnTone(betQuote(o, o.best).roi)}`}>{betQuote(o, o.best).retText}</span>
                </Link>
              </li>
            ))}
          </ul>
          {data.event_markets.length > 8 && <Link href={`/event/${m.event_id}`} className="mt-2 inline-flex min-h-11 items-center text-[13px] text-accent-hover">All {formatCount(data.event_markets.length + 1)} bets in this event<LinkPending late /></Link>}
        </section>
      )}
        </div>
      </details>
      <BetBar m={m} s={s} page={!onClose} />
    </Frame>
  );
}

/** "Bet Yes · pays 1.43x" with the live price; the number briefly highlights when the live book moves it (docs/17). */
function LiveBet({ s, pays, ask }: { s: Side; pays: string; ask?: number }) {
  const prev = useRef(ask);
  const [pulse, setPulse] = useState(0);
  useEffect(() => {
    if (ask !== undefined && prev.current !== undefined && ask !== prev.current) setPulse((n) => n + 1);
    prev.current = ask;
  }, [ask]);
  return (
    <div className="text-[13px] text-accent-softer">
      Bet <strong className="font-semibold text-accent-soft">{s.outcome}</strong> · pays{" "}
      <span key={pulse} data-testid="live-price" className={`rounded px-0.5 tabular-nums text-accent-soft ${pulse ? "price-pulse" : ""}`}>{pays}</span>
      {ask !== undefined && <span className="text-accent-softer"> live</span>}
    </div>
  );
}

/** UI v2 A-Detail: the bet button sits in a bar stuck to the bottom of the detail, with "Bet only what you can afford to lose." under it
 *  (VenueButton) and the state note over it. International-only bets show the label and the plain international link instead. */
function BetBar({ m, s, page }: { m: StoreMarket; s: Side; page: boolean }) {
  return (
    // edge to edge: a page has 16 px at its sides under 380 px wide and 20 above (app/layout.tsx), the drawer always 20. With 20 on both, the page
    // slid sideways on an iPhone 375 px wide (Dec 28).
    // only a real bet button sticks: an international-only bet (no button) keeps its label and link in the flow, so it never covers the page
    <div data-testid="bet-bar" className={m.us !== undefined && !primaryVenue(m) ? "flex flex-col gap-1" : `sticky z-20 border-t border-border bg-surface/95 pb-3 pt-3 backdrop-blur md:-mx-6 md:px-6 ${page ? "-mx-4 bottom-[calc(64px+env(safe-area-inset-bottom))] px-4 min-[380px]:-mx-5 min-[380px]:px-5 md:bottom-0" : "-mx-5 -bottom-10 px-5"}`}>
      {/* T-302 (§G1/§F1): same rule as the card. US-listed → Polymarket US; us === null → International only, with the
          international link kept as a plain secondary link that says US residents can't use it. Old scans (no `us`) unchanged. */}
      {m.us === undefined
        ? <VenueLink m={m} className="flex min-h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-input bg-accent px-4 font-semibold text-on-accent hover:bg-accent-hover" />
        : primaryVenue(m)
          ? <div className="flex flex-col gap-1">
              <VenueButton m={m} label={`${sideLabel(s)} on`} className="min-h-12 w-full sm:min-h-11" />
              {usOtherSide(m, s) ? <p data-testid="us-other-side" className="text-center text-xs text-muted">{intlNote(m, s)}</p> : m.us && m.us.ask != null && <p data-testid="us-price" className="text-center text-xs text-muted">Pays {betQuote(m, m.best).paysText} on Polymarket US · {US_SMALL_PRINT}</p>}
            </div>
          : <div className="flex flex-col gap-1">
              <p data-testid="intl-only" className="flex min-h-11 items-center justify-center rounded-input border border-border bg-raised/60 px-3 text-center text-xs text-muted">{INTL_ONLY}</p>
              <VenueLink m={m} className="inline-flex min-h-11 items-center justify-center gap-1.5 text-xs text-muted underline underline-offset-2 hover:text-text" />
              <p className="text-center text-xs text-muted">{NOT_FOR_US}</p>
            </div>}
    </div>
  );
}

function Actions({ m, s, reserve }: { m: StoreMarket; s: Side; reserve: ActionReserve }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${location.origin}/m/${m.id}?side=${s.side_index}`;   // always: without it the link's preview can't say which bet it is
    if (!(await copyText(url))) return void window.prompt("Copy this link", url);   // refused: it did nothing (Dec 29)
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  // docs/17 fix 10: the venue button gets its own full-width row; the rest sit under it as one even row
  const box = "items-center justify-center rounded-input border border-border bg-muted-bg text-text hover:border-accent-border";
  const btn = `flex min-h-11 flex-1 gap-1.5 whitespace-nowrap px-2.5 text-[13px] sm:px-3 ${box}`;   // px-2.5 on phones keeps the row on one line at 390 px
  const icon = `flex size-11 flex-none ${box}`;   // no px-3: conflicting padding classes made the star box 70 px
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5 sm:gap-2">
        <TradeButton m={m} s={s} className={btn} reserve={reserve.trade} />
        <AddToCombo m={m} s={s} className={btn} reserve={reserve.combo} />
        <div className={`flex flex-none ${box}`}><WatchStar marketId={m.id} side={s.side_index} market={m} tipAlign="left" /></div>
        <Link href={`/alerts?market=${m.id}&side=${s.side_index}`} className={btn}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
          {/* "me" drops visually under 400 px so the four controls stay on one row; the name stays "Alert me" */}
          Alert<span className="max-[399px]:sr-only"> me</span><LinkPending late />
        </Link>
        <button type="button" onClick={share} className={icon} aria-label={copied ? "Link copied" : "Copy a link to share"} title={copied ? "Link copied" : "Copy a link to share"}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {copied ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>}
          </svg>
          <span role="status" className="sr-only">{copied ? "Link copied" : ""}</span>
        </button>
        <ShareSheet marketId={m.id} className={icon} />{/* F13: share image + invite */}
      </div>
      {/* T-wt3: the parlay checker is open to every plan (Free within its daily check); its own row, so the button row above keeps its shape */}
      <div className="flex gap-3">
        {/* single-bet check: the same for every plan (Free's 1 a day is counted on the server) */}
        <Link href={checkHref(m.id, s.side_index as 0 | 1)} data-testid="check-this-bet" className="flex min-h-11 flex-1 items-center justify-center rounded-input text-[13px] font-medium text-accent-hover underline-offset-4 hover:underline">Check this bet<LinkPending late /></Link>
        <Link href={`/check/combo?m=${m.id}&side=${s.side_index}`} data-testid="add-combo-checker" className="flex min-h-11 flex-1 items-center justify-center rounded-input text-[13px] font-medium text-accent-hover underline-offset-4 hover:underline">Add to parlay checker<LinkPending late /></Link>
      </div>
    </div>
  );
}

function StakeSection({ x, live, fetchedAt, error, bookState, scanAt, stake, onStake }: {
  x?: Execution; live: boolean; fetchedAt?: number; error?: boolean; bookState?: string; scanAt: boolean; stake?: number; onStake: (n: number | undefined) => void;
}) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const v = x?.verdict;
  const check =
    bookState ? <span className="text-warning">{VERDICT_LABEL[bookState as keyof typeof VERDICT_LABEL] ?? bookState}</span>
    : !x ? <span className="text-muted">{error ? "Live price unavailable" : "Checking the live price…"}</span>
    : v === "worth it" && (x.capacity_usd == null || x.capacity_usd >= 100) ? <span className="text-accent">Price check ✓ fair fill</span>
    : v === "worth it" && x.capacity_usd != null ? <span className="text-warning">Only ~{money(Math.round(x.capacity_usd))} available at this price</span>
    : <span className={v === "thin" ? "text-warning" : "text-negative"}>{VERDICT_LABEL[v!]}</span>;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = typedNumber(text);
    onStake(Number.isFinite(n) && n > 0 && n <= 1e6 ? Math.round(n * 100) / 100 : undefined);
  };

  return (
    <section className={card} aria-labelledby="betnow">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 id="betnow" className="font-sans text-sm font-semibold">If you bet now</h2>
        <span className="text-xs" aria-live="polite">{check}</span>
      </div>
      {x && x.stakes.length > 0 ? (
        <table className="w-full border-collapse text-sm tabular-nums">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th scope="col" className="whitespace-nowrap py-1 pr-2 font-medium">You bet</th>
              <th scope="col" className="font-medium">You get back if it wins</th>
              <th scope="col" className="text-right font-medium" title="The model's own estimate at the price this stake fills at, before any correction from how similar past bets did. The headline's estimated return is the one to compare bets by.">Model&apos;s est. profit</th>
            </tr>
          </thead>
          <tbody>
            {x.stakes.map((r) => (
              <tr key={r.stake_usd} className={r.stake_usd === stake ? "text-accent-soft" : ""}>
                <td className="py-1.5 pr-2">{money(r.stake_usd)}{r.filled_usd < r.stake_usd - 0.01 && <span className="block text-xs text-warning">only {money(r.filled_usd)} fills</span>}</td>
                <td>{money(r.shares)}</td>
                <td className={`text-right ${r.expected_profit_usd >= 0 ? "text-accent" : "text-negative"}`}>{money(r.expected_profit_usd, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-[13px] text-muted">{bookState ? "Nobody is selling this side right now, so there is no price to fill at." : error ? "The live order book didn't answer. The numbers above are from the last scan." : "Loading the live order book…"}</p>
      )}
      <form onSubmit={submit} className="mt-3 flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-xs text-muted">
          Your own stake
          <span className="flex items-center rounded-[10px] border border-border bg-input focus-within:border-accent">
            <span className="pl-2.5 text-muted" aria-hidden="true">$</span>
            <input ref={input} type="text" inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(numberChars(e.target.value))} placeholder="250"
              className="min-h-10 w-full bg-transparent px-2 tabular-nums text-text placeholder:text-muted focus:outline-none" />
          </span>
        </label>
        <button type="submit" className="min-h-11 rounded-input border border-accent-border bg-accent-bg px-4 text-accent-soft hover:border-accent">Check</button>
      </form>
      {x && x.capacity_usd != null && x.capacity_usd > 0 && (
        <p className="mt-2.5 text-xs text-muted">The good price holds for bets up to about {money(Math.round(x.capacity_usd))}.</p>
      )}
      <p className="mt-1 text-xs text-muted">
        {live && fetchedAt ? `Live order book, checked ${ago(fetchedAt / 1000)}. Refreshes every 5 s.` : scanAt ? "From the last scan; live book unavailable." : ""}
      </p>
    </section>
  );
}

function TrackRecord({ data }: { data: MarketResponse }) {
  const m = data.market;
  return (
    <section className={card} aria-labelledby="record">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id="record" className="font-sans text-sm font-semibold">Track record</h2>
        {m.validated ? (
          <span className="rounded-full border border-accent-border bg-accent-bg px-2.5 py-0.5 text-xs text-accent-soft">Tested on past data</span>
        ) : (
          <span className="rounded-full bg-muted-bg px-2.5 py-0.5 text-xs text-warning">Not validated</span>
        )}
      </div>
      {/* T-hon1 (docs/launch/decisions.md): a test gain is not quoted, it bought at mid prices nobody could get. A test loss still shows. */}
      <p data-testid="tested-line" className="text-[13px] leading-relaxed text-soft" title={data.proof?.help}>
        Our backtest used prices you couldn&apos;t actually get; the live record below is the real one.
      </p>
      {data.proof ? <ProofLine p={data.proof} liveOnly testId="drawer-live" className="mt-1.5 text-[13px] leading-relaxed text-soft" /> : null}
      <p className="mt-2 text-xs text-muted">
        That is every best bet together, not this one bet.
      </p>
      {!m.validated && <p className="mt-2 text-[13px] text-warning">This kind of bet hasn&apos;t passed our checks. Treat the numbers as a rough guide.</p>}
    </section>
  );
}

function Warnings({ m, s, x }: { m: StoreMarket; s: Side; x?: Execution }) {
  const w: string[] = [];
  if (x && x.spread >= 0.05) w.push(`Wide spread: buyers and sellers are ${points(x.spread)} apart, so the price can move against you.`);
  if (x && x.verdict !== "not worth it" && x.capacity_usd != null && x.capacity_usd < 100) w.push(`Thin order book: only about ${money(Math.round(x.capacity_usd))} can be bought at a good price.`);
  if (s.edge >= 0.15) w.push("Higher risk: estimates this high have usually been too optimistic. In testing, bets that looked this good earned far less than shown. Bet small.");
  if (s.model_events < 50) w.push(`Small evidence: only ${formatCount(s.model_events)} past events like this.`);
  if (s.model_level === "all" || s.model_level === "cat")
    w.push(`Few past bets like this one, so the estimate leans on ${basisWords(m, s)}.`);
  if (!w.length) return null;
  return (
    <section aria-label="Warnings" className="rounded-inner border border-warning/30 bg-warning/5 p-4">
      <ul className="flex flex-col gap-1.5 text-[13px] text-soft">
        {w.map((t) => (
          <li key={t} className="flex gap-2"><span aria-hidden="true" className="mt-1.5 size-1.5 flex-none rounded-full bg-warning" />{t}</li>
        ))}
      </ul>
    </section>
  );
}

