"use client";
// Owner: Lane D2 (T-37 "Log this bet", T-38 Kelly sizing). The drawer renders <DrawerExtras market side />.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NumberInput, Segmented, btnPrimary, inner } from "@/components/kit";
import { feePerShare } from "@/lib/calc";
import { betFeeRate } from "@/lib/execution";
import { fetchEnds } from "@/lib/fetchEnds";
import { cash, edge, money, pays, pct, price } from "@/lib/format";
import { fullTitle } from "@/lib/card";
import { kelly, sizePart } from "@/lib/kelly";
import { getRepo } from "@/lib/repo";
import { useProfile } from "@/lib/repo/hooks";
import { savedWhere } from "@/lib/saved-where";
import type { Execution, Market } from "@/lib/types";
import dynamic from "next/dynamic";
import { VenuesBlock } from "./VenuesBlock";

// F14: Recharts stays out of the first-load bundle (check:js), like CurveChart
const PriceHistory = dynamic(() => import("./PriceHistory").then((m) => m.PriceHistory), { ssr: false, loading: () => <div className="h-[360px]" /> });

type Book = (Execution & { fetched_at: number }) | { verdict: string; book_ok: false };

async function fetchBook(token: string, q: number, cat: string, stake?: number): Promise<Book | null> {
  const p = new URLSearchParams({ token, q: String(q), cat });
  if (stake && stake > 0) p.set("stake", String(Math.round(stake * 100) / 100));
  try {
    const res = await fetchEnds(`/api/book?${p}`);
    const body = (await res.json()) as Book;   // read an error too: an unread body keeps the request open (lib/api-core.ts)
    return res.ok ? body : null;
  } catch { return null; }
}

/** UI v2 A-Detail "Price today": the price chart sits under the hero, outside "More numbers". */
export function DrawerHistory({ market, side }: { market: Market; side: 0 | 1 }) {
  // the page of one side drew the other side's price (Dec 29)
  return <PriceHistory id={market.id} outcome={(market.sides[side] ?? market.best).outcome} flip={side !== market.best.side_index} />;
}
/** Where else it can be bought, with each venue's payout: under "How to place it". */
export function DrawerVenues({ market }: { market: Market }) {
  return <VenuesBlock market={market} />;
}

/** `opened`: "More numbers" has been opened. The bet size asks for live prices, so it waits for that. */
export function DrawerExtras({ market, side, opened = true }: { market: Market; side: 0 | 1; opened?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      {opened && <Sizing market={market} side={side} />}
      <LogBet key={`${market.id}:${side}`} market={market} side={side} />
    </div>
  );
}

// Said as arithmetic ("the formula gives"), never as a suggestion: Kismet doesn't tell anyone what to bet (docs/01).
function Sizing({ market, side }: { market: Market; side: 0 | 1 }) {
  const profile = useProfile();
  const s = market.sides[side] ?? market.best;
  const [basis, setBasis] = useState<"low" | "est">("low");
  const q = basis === "low" ? s.win_prob_low : s.win_prob;
  const token = market.tokens[side];
  const [base, setBase] = useState<Book | null | "loading">("loading");
  const [fill, setFill] = useState<Execution["stakes"][number] | null | "none">(null);   // "none": asked, and no answer for that size

  useEffect(() => {
    let live = true;
    setBase("loading");
    if (!(q > 0 && q < 1) || !token) { setBase(null); return; }
    fetchBook(token, q, market.category).then((b) => live && setBase(b));
    return () => { live = false; };
  }, [token, q, market.category]);

  const ex = base && base !== "loading" && base.book_ok ? (base as Execution) : null;
  const cost = ex ? ex.best_ask + ex.fee_at_ask : s.ask + s.fee;
  const bankroll = profile.bankroll_usd;
  const k = bankroll ? kelly({ q, p: cost, bankroll, fraction: profile.kelly_fraction, capacity: ex?.capacity_usd ?? null }) : null;
  const stakeUsd = k && k.stake >= 1 ? Math.round(k.stake * 100) / 100 : 0;

  useEffect(() => {
    let live = true;
    setFill(null);
    if (!stakeUsd || !token || !ex) return;
    fetchBook(token, q, market.category, stakeUsd).then((b) => {
      if (!live) return;
      // a check that failed stayed on "Checking the price for that size…" (Dec 25)
      setFill((b?.book_ok ? (b as Execution).stakes.find((r) => Math.abs(r.stake_usd - stakeUsd) < 0.01) : null) ?? "none");
    });
    return () => { live = false; };
  }, [stakeUsd, token, q, market.category, ex]);

  return (
    <section aria-labelledby="sizing-h" className={`${inner} flex flex-col gap-3 p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sizing-h" className="font-semibold">Bet size</h2>
        <Segmented label="Win chance used for the bet size" value={basis} onChange={setBasis}
          options={[{ value: "low", label: `Cautious ${pct(s.win_prob_low)}` }, { value: "est", label: `Estimate ${pct(s.win_prob)}` }]} />
      </div>
      {!bankroll ? (
        <p className="text-sm text-soft">Add your betting money in <Link href="/settings#s-sizing" className="-my-3 inline-flex min-h-11 min-w-11 items-center text-accent-hover underline underline-offset-4">Settings</Link> to see what the bet size formula gives here.</p>
      ) : base === "loading" ? (
        <p className="text-sm text-muted" aria-live="polite">Checking the live price…</p>
      ) : !k ? (
        <p className="text-sm text-muted">Not available for this price.</p>
      ) : k.f_star <= 0 || stakeUsd === 0 ? (
        <p className="text-sm text-soft">At {price(cost)} with a {pct(q)} win chance, the formula gives $0: the price is at or above the chance.</p>
      ) : (
        <p className="text-sm leading-relaxed text-soft" aria-live="polite">
          <span className="font-semibold text-text">The formula gives {money(stakeUsd)} ({k.shares.toFixed(1)} shares), using {sizePart(profile.kelly_fraction)}.</span>{" "}
          {fill === "none" ? "We couldn't check the price for that size, so this uses the best price." : fill ? <>At {money(stakeUsd)} you would pay {price(fill.avg_price)} on average{profile.numbers_mode === "pro" ? <> and the gap is {edge(fill.edge)}</> : <>, pays {pays(fill.avg_price)}</>}.</> : ex ? "Checking the price for that size…" : "The live price didn't answer, so this uses the last one we saw."}
          {k.capped && <> Limited to about {money(ex?.capacity_usd)}: that is all there is at a good price.</>}
        </p>
      )}
      <p className="text-xs text-muted">Math on your own betting money{bankroll ? ` (${money(bankroll)})` : ""} with the Kelly formula, not advice. Change it in Settings.</p>
    </section>
  );
}

function LogBet({ market, side }: { market: Market; side: 0 | 1 }) {
  const profile = useProfile();
  const s = market.sides[side] ?? market.best;
  const rate = betFeeRate(s, market.category);
  const [typed, setAmount] = useState<number | null>();   // undefined until typed: the bettor's own usual amount, also when the account loads late
  const amount = typed === undefined ? profile.default_stake_usd : typed;
  const [cents, setCents] = useState<number | null>(+(s.ask * 100).toFixed(1));
  const [saved, setSaved] = useState(false);
  const busy = useRef(false);   // a ref, so a second tap in the same instant is already refused
  const p = cents === null ? NaN : cents / 100;
  const valid = p > 0 && p < 1 && amount !== null && amount > 0 && amount <= 1e6;
  const fee = valid ? feePerShare(p, rate) : 0;
  const stake = valid ? amount : 0;   // dollars, fee included; My bets keeps shares
  const shares = stake / (p + fee);

  const save = async () => {
    if (!valid || busy.current) return;
    busy.current = true;
    try {
      await getRepo().journal.insert({
        market_id: market.id, side_index: side, outcome: s.outcome, question: market.question,
        category: market.category, niche: market.niche, price: p, shares, fee, placed_at: new Date().toISOString(),
        model_win_prob: s.win_prob, model_edge: s.win_prob - p - fee, closing_price: null,
        result: null, settled_at: null, pnl_usd: null, tags: [], note: null,
      });
      setSaved(true);
    } finally {   // a failed save is said by SaveFailed, site-wide
      busy.current = false;
    }
  };

  return (
    <section aria-labelledby="log-h" className={`${inner} flex flex-col gap-3 p-4`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="log-h" className="font-semibold">Log this bet</h2>
        <span className="text-xs text-muted">{s.outcome} · Won before {pct(s.win_prob)}</span>
      </div>
      {saved ? (
        <p className="text-sm text-soft" role="status">
          Logged {cash(stake)} on {fullTitle(market, s)} at {price(p)}. <Link href="/bets" className="text-accent-hover hover:underline">See My bets</Link>{" "}
          <button type="button" className="text-muted underline-offset-2 hover:text-text hover:underline" onClick={() => setSaved(false)}>Log another</button>
        </p>
      ) : (
        <>
          <p className="text-xs text-muted">For bets you placed on Polymarket. {savedWhere().log}</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
              Price you paid
              <NumberInput ariaLabel="Price you paid, as a percent" value={cents} onChange={setCents} suffix="%" min={0.1} />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
              Amount you bet
              <NumberInput ariaLabel="Amount in dollars" value={amount} onChange={setAmount} prefix="$" min={0} />
            </label>
          </div>
          <p className="text-sm text-soft tabular-nums">
            {valid ? <>{cash(stake)} with the fee included. Pays {cash(shares)} if it wins.</> : "Enter a price between 0.1% and 99.9%, and an amount up to $1,000,000."}
          </p>
          <button type="button" className={btnPrimary} onClick={save} disabled={!valid}>Log this bet</button>
        </>
      )}
    </section>
  );
}

