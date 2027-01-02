"use client";
// /tools (T-27, docs/05 F-15): return calculator, payout, fee, Kelly, multi-bet EV. All client-side.
import type { ReactNode } from "react";
import { Field, NumberInput, Segmented, Tabs, btn, btnGhost } from "@/components/kit";
import { expectedReturn, feePerShare, multiBet, orderFee, type Bet } from "@/lib/calc";
import { cash, DASH, edge, money, pct, price, ret } from "@/lib/format";
import { kelly, sizePart } from "@/lib/kelly";
import { useKept } from "./kept";
import { PayoutTab } from "./Payout";
import { FeeSelect, Headline, KALSHI_FEE, Layout, Lines, rateOf } from "./parts";
import { useProfile } from "@/lib/repo/hooks";

type Tab = "return" | "payout" | "fee" | "kelly" | "multi";
const TABS = [
  { value: "payout", label: "Payout" }, { value: "return", label: "Average return" },
  { value: "fee", label: "Fee" }, { value: "kelly", label: "Bet size" }, { value: "multi", label: "Several bets" },
] as const;

const c2p = (c: number | null) => (c === null ? NaN : c / 100);

function ReturnTab() {
  const pro = useProfile().numbers_mode === "pro";
  const [p, setP] = useKept<number | null>("return.p", 68);
  const [q, setQ] = useKept<number | null>("return.q", 75);
  const [fee, setFee] = useKept("return.fee", KALSHI_FEE);
  const r = expectedReturn(c2p(p), c2p(q), rateOf(fee));
  return (
    <Layout
      inputs={<>
        <Field label="Price (% per share, pays $1 if it hits)">{(id) => <NumberInput id={id} value={p} onChange={setP} min={1} suffix="%" />}</Field>
        <Field label="Win chance (%)" hint="Your own estimate.">{(id) => <NumberInput id={id} value={q} onChange={setQ} min={0} suffix="%" />}</Field>
        <Field label="Fee">{(id) => <FeeSelect id={id} value={fee} onChange={setFee} allowNone />}</Field>
      </>}
      result={<>
        <Headline label="Return at this win chance (calculation)" value={r ? ret(r.roi_pct) : DASH} sub={r ? <>By this math, $100 bets average {money(r.profit_100, true)} each. Any single bet can lose.</> : "Enter a price between 1% and 99%."} />
        <Lines rows={[
          ["Break-even win chance", r ? `${(r.break_even * 100).toFixed(1)}%` : DASH],
          ["Fee per share", r ? price(r.fee) : DASH],
          ["You pay per share", r ? price(r.cost) : DASH],
          ...(pro ? [["Gap per share", r ? edge(r.edge) : DASH] as [string, ReactNode]] : []),
        ]} />
        {/* it said "based on how similar past bets resolved": here the chance is the one typed above (Jan 1) */}
        <p className="text-xs text-muted">If you made this kind of bet many times and it won as often as you typed, this is the average profit per dollar. Any single bet can lose.</p>
      </>}
    />
  );
}

function FeeTab() {
  const [p, setP] = useKept<number | null>("fee.p", 50);
  const [shares, setShares] = useKept<number | null>("fee.shares", 100);
  const [fee, setFee] = useKept("fee.fee", KALSHI_FEE);
  const rate = rateOf(fee);
  const pp = c2p(p);
  const valid = pp > 0 && pp < 1;
  const per = valid ? feePerShare(pp, rate) : null;
  const total = valid && shares !== null ? orderFee(pp, rate, shares, fee === KALSHI_FEE) : null;
  return (
    <Layout
      inputs={<>
        <Field label="Price (%)">{(id) => <NumberInput id={id} value={p} onChange={setP} min={1} suffix="%" />}</Field>
        <Field label="Shares">{(id) => <NumberInput id={id} value={shares} onChange={setShares} min={0} />}</Field>
        <Field label="Site and its fee" hint="Kalshi charges the same rate on nearly every bet. Polymarket's depends on the topic.">{(id) => <FeeSelect id={id} value={fee} onChange={setFee} />}</Field>
      </>}
      result={<>
        <Headline label="Total fee" value={total !== null ? cash(total) : DASH} sub={per !== null ? <>{price(per)} per share · rate × price × (1 − price)</> : "Enter a price between 1% and 99%."} />
        {/* cash(): to the cent at any size. Whole dollars from $100 hid the fee: 300 shares at 50% read "$150", a $5.25 fee, "$155" in all (Dec 28) */}
        <Lines rows={[
          ["Fee rate", `${+(rate * 100).toFixed(1)}%`],
          ["Cost of the shares", valid && shares !== null ? cash(pp * shares) : DASH],
          ["Total with fee", total !== null && shares !== null ? cash(pp * shares + total) : DASH],
        ]} />
        <p className="text-xs text-muted">The fee is largest at 50% and shrinks toward 1% and 99%.{fee === KALSHI_FEE && " Kalshi rounds the total up to the next cent."}</p>
      </>}
    />
  );
}

function KellyTab() {
  const profile = useProfile();
  const [q, setQ] = useKept<number | null>("kelly.q", 60);
  const [p, setP] = useKept<number | null>("kelly.p", 50);
  // What Settings has, until something else is typed here. Read once, a tap here before the account had loaded kept $1,000 and a quarter (Dec 27).
  const [typedBank, setBank] = useKept<number | null | undefined>("kelly.typedBank", undefined);
  const [pickedFrac, setFrac] = useKept<string | undefined>("kelly.pickedFrac", undefined);
  const bank = typedBank === undefined ? profile.bankroll_usd ?? 1000 : typedBank;
  const frac = pickedFrac ?? String(profile.kelly_fraction);
  const [fee, setFee] = useKept("kelly.fee", KALSHI_FEE);   // no fee made every size too big (Dec 27)
  const pp = c2p(p);
  const cost = pp + feePerShare(pp, rateOf(fee));
  const k = kelly({ q: c2p(q), p: cost, bankroll: bank ?? NaN, fraction: Number(frac) });
  return (
    <Layout
      inputs={<>
        <Field label="Win chance (%)">{(id) => <NumberInput id={id} value={q} onChange={setQ} min={0} suffix="%" />}</Field>
        <Field label="Price (%)">{(id) => <NumberInput id={id} value={p} onChange={setP} min={1} suffix="%" />}</Field>
        <Field label="Fee">{(id) => <FeeSelect id={id} value={fee} onChange={setFee} allowNone />}</Field>
        <Field label="Betting money">{(id) => <NumberInput id={id} value={bank} onChange={setBank} min={0} prefix="$" />}</Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted">How much of the size to use</span>
          <Segmented label="How much of the size to use" value={frac} onChange={setFrac}
            options={[{ value: "0.1", label: "10%" }, { value: "0.25", label: "Quarter" }, { value: "0.5", label: "Half" }, { value: "1", label: "Full" }]} />
        </div>
      </>}
      result={<>
        <Headline label="Full size, as a share of your betting money" testId="full-kelly" value={k ? pct(Math.max(0, k.f_star)) : DASH}
          sub={k ? (k.f_star > 0 ? <>Using {sizePart(Number(frac))}: {money(k.stake)} ({k.shares.toFixed(1)} shares)</> : `${p !== null && q !== null && p < q ? "With the fee, the price" : "The price"} is not below your win chance, so the formula gives $0.`) : "Enter a win chance, a price between 1% and 99% and your betting money."} />
        <Lines rows={[
          ["Formula", "(win chance − price) ÷ (1 − price)"],
          ["Price incl. fee", Number.isFinite(cost) && pp > 0 && pp < 1 ? price(cost) : DASH],
          ["Bet size", k ? money(k.stake) : DASH],
        ]} />
        <p className="text-xs text-muted">The Kelly formula on your own numbers, not advice. The full size can lose a lot quickly; a smaller part is more careful. A wrong win chance makes any size wrong.</p>
      </>}
    />
  );
}

const newBet = (): Bet & { key: number } => ({ key: Math.random(), stake: 100, price: 0.5, winProb: 0.55, rate: 0 });
function MultiTab() {
  const [fee, setFee] = useKept("multi.fee", KALSHI_FEE);   // Dec 27: "Before fees" on every bet, so a list that loses money after the fee read as a profit
  const [bets, setBets] = useKept("multi.bets", () => [newBet(), { ...newBet(), price: 0.3, winProb: 0.36 }]);
  const set = (i: number, patch: Partial<Bet>) => setBets((b) => b.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const m = multiBet(bets.map((b) => ({ ...b, rate: rateOf(fee) })));
  return (
    <Layout
      inputs={<>
        <p className="text-sm text-muted">Separate bets, not a parlay: each one wins or loses on its own, and the calculated profits add up.</p>
        <ol className="flex flex-col gap-3">
          {bets.map((b, i) => (
            <li key={b.key} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
              <Field label={`Bet ${i + 1} stake`}>{(id) => <NumberInput id={id} value={Number.isFinite(b.stake) ? b.stake : null} onChange={(v) => set(i, { stake: v ?? NaN })} prefix="$" min={0} />}</Field>
              <Field label="Price">{(id) => <NumberInput id={id} value={Number.isFinite(b.price) ? +(b.price * 100).toFixed(2) : null} onChange={(v) => set(i, { price: c2p(v) })} suffix="%" />}</Field>
              <Field label="Win chance">{(id) => <NumberInput id={id} value={Number.isFinite(b.winProb) ? +(b.winProb * 100).toFixed(2) : null} onChange={(v) => set(i, { winProb: c2p(v) })} suffix="%" />}</Field>
              <button type="button" className={btnGhost} aria-label={`Remove bet ${i + 1}`} onClick={() => setBets((x) => x.filter((_, j) => j !== i))} disabled={bets.length < 2}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className={`${btn} self-start`} onClick={() => setBets((b) => [...b, newBet()])} disabled={bets.length >= 12}>Add a bet</button>
        <Field label="Site and its fee">{(id) => <FeeSelect id={id} value={fee} onChange={setFee} allowNone />}</Field>
      </>}
      result={<>
        <Headline label="Calculated profit, all bets" value={m ? money(m.expected_profit, true) : DASH} sub={m ? <>{ret(m.roi_pct)} calculated return on {money(m.stake)} staked, at the win chances you entered</> : "Add a bet with a stake, a price and a win chance."} />
        <Lines rows={[
          ["Bets counted", m ? String(m.valid) : DASH],
          ["Chance at least one hits", m ? pct(m.any_win) : DASH],
          ["Chance all of them lose", m ? pct(m.all_lose) : DASH],
        ]} />
        <p className="text-xs text-muted">{rateOf(fee) > 0 ? "After the site's fee." : "Before fees."} Assumes the bets don&apos;t depend on each other.</p>
      </>}
    />
  );
}

export function Calculators() {
  const [tab, setTab] = useKept<Tab>("calculators.tab", "payout");
  return (
    <div className="flex flex-col gap-5">
      <Tabs label="Calculators" value={tab} tabs={TABS} onChange={setTab} />
      <div role="tabpanel" aria-label={TABS.find((t) => t.value === tab)!.label}>
        {tab === "return" ? <ReturnTab /> : tab === "payout" ? <PayoutTab /> : tab === "fee" ? <FeeTab /> : tab === "kelly" ? <KellyTab /> : <MultiTab />}
      </div>
    </div>
  );
}
