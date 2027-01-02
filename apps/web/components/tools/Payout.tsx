"use client";
// The first calculator on /tools (Dec 24): "I bet $10, what do I get back?", after the site's fee. It was the second tab, had no amount, and
// left the fee out.
import { useKept } from "./kept";
import { Field, NumberInput, Segmented } from "@/components/kit";
import { feePerShare } from "@/lib/calc";
import { DASH } from "@/lib/format";
import { numberText } from "@/lib/intl";
import { kalshiMultText, kalshiPays } from "@/lib/kalshiHome";
import { formatOdds, fromAmerican, fromDecimal } from "@/lib/odds";
import { FeeSelect, Headline, KALSHI_FEE, Layout, Lines, rateOf } from "./parts";

type PayMode = "cents" | "decimal" | "american";
const NO_FEE = "0:none";
const START: Record<PayMode, number> = { cents: 68, american: 150, decimal: 2.5 };
const dollars = (v: number) => "$" + numberText(Math.round(v * 100) / 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** What `stake` dollars gives back if it wins, after the fee. Kalshi: the very figure its cards show (lib/kalshiHome.ts), so the two never disagree. */
export function payout(p: number | null, stake: number | null, fee: string): { back: number; mult: number; cost: number } | null {
  if (p === null || !(p > 0 && p < 1) || stake === null || !(stake > 0)) return null;
  const mult = fee === KALSHI_FEE ? kalshiPays(p) : 1 / (p + feePerShare(p, rateOf(fee)));
  return mult ? { back: stake * mult, mult, cost: 1 / mult } : null;
}

export function PayoutTab() {
  const [mode, setMode] = useKept<PayMode>("payout.mode", "cents");
  const [v, setV] = useKept<number | null>("payout.v", START.cents);
  const [minus, setMinus] = useKept("payout.minus", false);   // American odds: an iPhone's number pad has no minus key, so "−200", any favorite, couldn't be typed (Dec 27)
  const [stake, setStake] = useKept<number | null>("payout.stake", 10);
  const [fee, setFee] = useKept("payout.fee", KALSHI_FEE);
  const p = v === null ? null : mode === "cents" ? (v > 0 && v < 100 ? v / 100 : null) : mode === "decimal" ? fromDecimal(v) : fromAmerican(minus ? -v : v);
  const r = payout(p, stake, fee);
  // a sportsbook's odds already hold its cut: no fee on top until a site is picked
  const enterAs = (m: PayMode) => { setMode(m); setV(START[m]); setMinus(false); setFee(m === "cents" ? KALSHI_FEE : NO_FEE); };
  return (
    <Layout
      inputs={<>
        <Field label="You bet">{(id) => <NumberInput id={id} value={stake} onChange={setStake} min={0} prefix="$" />}</Field>
        <Segmented label="Enter as" value={mode} onChange={enterAs}
          options={[{ value: "cents", label: "Price %" }, { value: "american", label: "+150 odds" }, { value: "decimal", label: "2.50 odds" }]} />
        <Field label={mode === "cents" ? "Price (%)" : mode === "decimal" ? "Decimal odds (e.g. 2.50)" : "American odds (e.g. +150 or −200)"}>
          {(id) => mode !== "american" ? <NumberInput id={id} value={v} onChange={setV} suffix={mode === "cents" ? "%" : undefined} /> : (
            <div className="flex items-center gap-2">
              <Segmented label="Plus or minus" value={minus ? "-" : "+"} onChange={(x) => setMinus(x === "-")} options={[{ value: "+", label: "+" }, { value: "-", label: "−" }]} />
              {/* a minus typed on a keyboard that has one moves the switch */}
              <div className="min-w-0 flex-1"><NumberInput id={id} value={v} onChange={(n) => { if (n !== null && n < 0) setMinus(true); setV(n === null ? null : Math.abs(n)); }} /></div>
            </div>
          )}
        </Field>
        <Field label="Site and its fee">{(id) => <FeeSelect id={id} value={fee} onChange={setFee} allowNone />}</Field>
      </>}
      result={<>
        <Headline label="You get back if it wins" testId="payout-back" value={r ? dollars(r.back) : DASH}
          sub={r && stake ? <>{dollars(r.back - stake)} profit on {dollars(stake)}. If it loses, you lose the {dollars(stake)}.</> : "Enter an amount and a valid price or odds."} />
        <Lines rows={[
          ["Pays", r ? kalshiMultText(r.mult) : DASH],
          ["Has to win this often to break even", r ? `${(r.cost * 100).toFixed(1)}%` : DASH],
          ["Decimal odds, before the fee", p ? formatOdds(p, "decimal") : DASH],
          ["American odds, before the fee", p ? formatOdds(p, "american") : DASH],
        ]} />
        <p className="text-xs text-muted">{fee === NO_FEE ? "No fee counted." : "The site's fee is already taken out."} Prices move: the site shows the final one before you place the bet.</p>
      </>}
    />
  );
}
