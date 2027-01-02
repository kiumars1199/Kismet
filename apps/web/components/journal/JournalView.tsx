"use client";
// /bets "My bets" (T-37, docs/05 F-12; UI v2 step 6): open bets, then settled bets, as simple cards; settlement on load. Totals, charts, CSV, saved bets: under "More".
import { fileDay, saveFile } from "@/lib/saveFile";
import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Dialog, NumberInput, Segmented, Stat, btn, btnDanger, btnGhost, btnPrimary, card, input } from "@/components/kit";
import { InfoTip } from "@/components/market/bits";
import { LogUpsell } from "@/components/journal/LogBetButton";
import { loggedTitle } from "@/lib/card";
import { KALSHI_ID_PREFIX, kalshiMultText, kalshiPct, kalshiTitle } from "@/lib/kalshiHome";
import { chancePct } from "@/lib/chance";
import { useEntitlements } from "@/lib/entitlements";
import { fetchEnds } from "@/lib/fetchEnds";
import { cash, DASH, edge, formatCount, money, pct, plural, ret } from "@/lib/format";
import { beatClose, betPays, breakdown, splitTitle, byHand, clv, day, fromCsv, hasPage, idsToSettle, KALSHI_PARLAY_PREFIX, kalshiGrades, OWN_BET_PREFIX, pnl, priceFrom, settledLine, settlePatch, splitBets, splitWorth, stake, summarize, toCsv, type Result, type Settlement } from "@/lib/journal";
import { getRepo, storeReady } from "@/lib/repo";
import { together } from "@/lib/together";
import { useOnce } from "@/lib/useOnce";
import { warmed } from "@/lib/warmed";
import { wentBack } from "@/lib/wentBack";
import { useCameBack } from "@/lib/online";
import { useCollection, useProfile, useStoreState } from "@/lib/repo/hooks";
import { StoreNotice } from "@/components/auth/StoreNotice";
import type { JournalEntry } from "@/lib/repo/types";
import { numberText } from "@/lib/intl";
import { mostBack } from "@/lib/mostBack";

const [AddBet, useAddBetWarm] = warmed(dynamic(() => import("./AddBet").then((m) => m.AddBet), { ssr: false }), () => import("./AddBet").then((m) => m.AddBet));   // after the page, before the tap
const JournalCharts = dynamic(() => import("./JournalCharts").then((m) => m.JournalCharts), { ssr: false, loading: () => <div aria-hidden="true" className="h-[312px] animate-pulse rounded-card bg-muted-bg" /> });


/** POST /api/settle for open rows (and rows missing a closing price), then patch them in the repo. */
function useSettlement(rows: JournalEntry[]) {
  const [state, setState] = useState<"idle" | "checking" | "done" | "error">("idle");
  const ran = useRef(false);
  const [round, setRound] = useState(0);
  useCameBack(() => { ran.current = false; setRound((n) => n + 1); });   // a game that ended while the page sat in the background
  useEffect(() => {
    if (ran.current || !rows.length) return;
    const ids = idsToSettle(rows);
    ran.current = true;
    if (!ids.length) return;
    setState("checking");
    fetchEnds("/api/settle", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) })
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, Settlement>>) : Promise.reject()))
      .then(async (res) => {
        await together(rows.filter((r) => res[r.market_id]), 50, async ({ id }) => {
          const row = await getRepo().journal.get(id);   // as it is now: a result marked, or a bet deleted, during the check stays that way (Dec 23)
          const p = row && settlePatch(row, res[row.market_id]);
          if (p) await getRepo().journal.update(id, p);
        });
        setState("done");
      })
      .catch(() => setState("error"));
  }, [rows, round]);
  return state;
}

/** "+$12.40" / "−$5.00" / "$0.00": the user's own net, in plain dollars. */
const net = (n: number) => `${n < 0 ? "−" : n > 0 ? "+" : ""}$${numberText(Math.abs(n), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** "$1,230.77": what a bet brings back, always to the cent. A payout from $1,000 was in whole dollars and a stake from $100 too, so a card read
 *  "$151 → $1,254 +$1,103.67" (Dec 28). The stake beside it is cash(). */
const toCent = (n: number) => `$${numberText(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const NONE_ALL = { open: false, settled: false };
/** What "Show all" opened, for Back: a bet opened far down the list, then Back, and the list was 20 bets again and the place gone (Jan 2). */
let shownAll: typeof NONE_ALL | null = null;
const SHOWN = 20;   // cards shown per list before "Show all"

export function JournalView({ more, foot }: { more?: ReactNode; /** the page's last line: with More, it waits for the bets */ foot?: ReactNode }) {
  const rows = useCollection("journal");
  const store = useStoreState();
  const [moreOpen, setMoreOpen] = useState(false);   // the charts load once More has been opened
  const saved = useCollection("watchlist");   // bets saved with the star live on My list; the link is under More
  const profile = useProfile();
  const { can, known } = useEntitlements();
  const pro = profile.numbers_mode === "pro";
  const settle = useSettlement(rows);
  const s = useMemo(() => summarize(rows), [rows]);
  const { open, settled } = useMemo(() => splitBets(rows), [rows]);
  const line = useMemo(() => settledLine(rows), [rows]);
  const riding = useMemo(() => ({ staked: open.reduce((a, b) => a + stake(b), 0), ...mostBack(open) }), [open]);   // money on bets not settled yet
  const [all, show] = useState(() => (wentBack() !== null && shownAll) || NONE_ALL);
  const setAll = (next: (a: typeof NONE_ALL) => typeof NONE_ALL) => { shownAll = next(all); show(shownAll); };
  useEffect(() => { if (wentBack() === null) shownAll = null; }, []);   // opened by a tab or a link: short again, also for the next Back
  const [editing, setEditing] = useState<JournalEntry | null>(null);
  const [adding, setAdding] = useState(false);
  useAddBetWarm();
  const [msg, setMsg] = useState<string | null>(null);
  const beat = useMemo(() => {
    const known = rows.map(beatClose).filter((x): x is boolean => x !== null);
    return { n: known.filter(Boolean).length, of: known.length };
  }, [rows]);
  const clvRel = useMemo(() => {
    const xs = rows.filter((r) => r.closing_price !== null && r.price > 0).map((r) => (clv(r)! / r.price) * 100);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  }, [rows]);

  const exportCsv = () => saveFile(new Blob(["\uFEFF" + toCsv(rows)], { type: "text/csv;charset=utf-8" }) /* the mark that tells Excel to read "Atlético" right, as All bets\' export has */, `my-bets-${fileDay()}.csv`);
  const importCsv = async (file: File) => {
    const text = await file.text();
    await storeReady();   // the bets already here are known only once the account has loaded
    const { rows: add, skipped, already } = fromCsv(text, await getRepo().journal.list());
    let done = 0;
    try {
      await together(add, 10, async (r) => { await getRepo().journal.insert(r); done++; });
    } catch (e) {
      setMsg(`Saved ${formatCount(done)} of ${formatCount(add.length)} bets, then it stopped. Import the same file again to add the rest: bets already here are left alone.`);
      throw e;   // SaveFailed says why
    }
    // another site's file, or an empty one: "Imported 0 bets, skipped 1 row missing market, side, price or shares" didn't say what file to pick (Dec 31)
    if (!add.length && !already) return setMsg("No bets found in that file. It needs to be a file you saved with Export CSV.");
    setMsg(`Imported ${formatCount(add.length)} bet${add.length === 1 ? "" : "s"}${already ? `, ${formatCount(already)} already here` : ""}${skipped ? `, skipped ${formatCount(skipped)} row${skipped === 1 ? "" : "s"} missing market, side, price or shares` : ""}.`);
  };
  const runImport = useOnce(importCsv);

  return (
    <div className="grid grid-cols-1 gap-5">
      <p className="min-h-5 text-sm text-muted empty:hidden" role="status" aria-live="polite">{msg}</p>

      {known && can("journal") && store === "ready" && (
        <button type="button" data-testid="add-bet" onClick={() => setAdding(true)} className={`${rows.length ? btn : btnPrimary} min-h-14 w-full justify-center rounded-[18px] text-base`}>+ Add a bet</button>
      )}
      {!rows.length && store !== "ready" ? <StoreNotice what="your bets" /> : !rows.length ? (
        <section data-testid="mybets-empty" className="flex flex-col items-start gap-3">
          {/* Free has no "I placed this" button: don't send them looking for it. What tracking needs is said once, by <LogUpsell> below */}
          <p className="text-[15px] text-soft">{known && !can("journal") ? "No bets yet." : "No bets yet. Add one you placed, or tap “I placed this” on a bet in Today."}</p>
          <Link href="/" data-testid="mybets-to-today" className={known && can("journal") ? btn : btnPrimary}>Go to Today<LinkPending late /></Link>
        </section>
      ) : (
        <>
          <section aria-labelledby="mybets-open-h" data-testid="mybets-open" className="grid grid-cols-1 gap-3">
            {/* "Checking your results…" stands beside the heading. On a line of its own at the top it pushed every bet down 40 px and back up a second
                later, each time My bets was opened or looked at again: a tap in between hit the wrong button (Jan 1) */}
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id="mybets-open-h" className="text-lg font-semibold">Open bets{open.length ? ` · ${formatCount(open.length)}` : ""}</h2>
              <span role="status" data-testid="mybets-checking" className="text-[13px] text-muted">{settle === "checking" ? "Checking your results…" : ""}</span>
            </div>
            {open.length === 0 && <p className="text-sm text-muted">No open bets. Bets you log stay here until they settle.</p>}
            {open.length > 0 && <p data-testid="open-summary" className="text-[15px] text-soft">You bet <span className="font-semibold tabular-nums text-text">{toCent(riding.staked)}</span>{open.length < 2 ? null
              : riding.all ? <> · <span className="tabular-nums">{toCent(riding.back!)}</span> back if they all win</>
              : riding.back === null ? <>. They can&apos;t all win.</>
              : <> · up to <span className="tabular-nums">{toCent(riding.back)}</span> back. They can&apos;t all win.</>}</p>}
            <BetList rows={all.open ? open : open.slice(0, SHOWN)} tz={profile.timezone} onEdit={setEditing} />
            {open.length > SHOWN && !all.open && <button type="button" className={`${btn} min-h-11`} onClick={() => setAll((a) => ({ ...a, open: true }))}>Show all {formatCount(open.length)}</button>}
            <p role="status" className="text-sm text-muted empty:hidden">{settle === "error" ? "Couldn't check results just now. They'll update next visit." : ""}</p>
          </section>

          {settled.length > 0 && (
            <section aria-labelledby="mybets-settled-h" data-testid="mybets-settled" className="grid grid-cols-1 gap-3">
              <h2 id="mybets-settled-h" className="text-lg font-semibold">Settled bets</h2>
              <p data-testid="settled-summary" className="text-[15px] text-soft">
                <span className="font-semibold text-text">{formatCount(line.won)} won · {formatCount(line.lost)} lost{line.other ? ` · ${formatCount(line.other)} with no winner` : ""}</span>
                {" · "}<span data-testid="settled-net" className={`font-bold tabular-nums ${line.net > 0 ? "text-positive" : line.net < 0 ? "text-negative" : "text-text"}`}>{net(line.net)}</span>
              </p>
              <BetList rows={all.settled ? settled : settled.slice(0, SHOWN)} tz={profile.timezone} onEdit={setEditing} />
              {settled.length > SHOWN && !all.settled && <button type="button" className={`${btn} min-h-11`} onClick={() => setAll((a) => ({ ...a, settled: true }))}>Show all {formatCount(settled.length)}</button>}
            </section>
          )}
        </>
      )}

      {/* nothing to tap under "Loading your bets…": the bets push it down as they land, and the tap opened one of them (Dec 24) */}
      {(rows.length > 0 || store !== "loading") && <>
      <LogUpsell />

      {/* Everything advanced sits behind this one tap: saved bets, CSV, profit totals and charts, the paper account. */}
      <details data-testid="mybets-more" className="group" onToggle={(e) => { if (e.currentTarget.open) setMoreOpen(true); }}>
        <summary className="inline-flex min-h-11 min-w-11 cursor-pointer items-center text-[15px] font-semibold text-accent [&::-webkit-details-marker]:hidden">More</summary>
        <div className="mt-3 grid grid-cols-1 gap-6">
          <Link href="/watchlist" data-testid="mybets-saved" className={`${card} flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:border-accent-border`}>
            <span className="flex flex-col">
              <span className="font-semibold">Saved bets{saved.length ? ` · ${formatCount(saved.length)}` : ""}</span>
              <span className="text-[13px] text-faint">{saved.length ? "Bets you starred, to watch before you place them" : "Star a bet to save it here for later"}</span>
            </span>
            <span aria-hidden="true" className="text-xl text-faint">›</span><LinkPending late />
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn} onClick={exportCsv} disabled={!rows.length}>Export CSV</button>
            <label className={`${btn} cursor-pointer`}>
              Import CSV
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void runImport(f); e.target.value = ""; }} />
            </label>
          </div>
          {rows.length > 0 && (
            <>
              {/* three across: the page is one column of cards, and seven across cut "$14,192" to "$14,19" on a computer (Dec 30) */}
              <div data-testid="mybets-totals" className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <Stat label="Bets" value={s.open ? `${formatCount(s.bets)} · ${formatCount(s.open)} open` : formatCount(s.bets)} />
                <Stat label="Staked" value={money(s.staked)} />
                <Stat label="Profit / loss" value={s.settled ? money(s.pnl, true) : DASH} info={<InfoTip label="What profit / loss means" text="What your settled bets paid back, minus what you paid for them, fees included. Open bets don't count yet." />} />
                <Stat label="Return (ROI)" value={ret(s.roi)} info={<InfoTip label="What return means" text="Your profit or loss as a share of what you staked on settled bets. +10% means $10 made for every $100 bet." />} />
                <Stat label="Win rate" value={pct(s.win_rate)} info={<InfoTip label="What win rate means" text="How many of your settled bets won. Refunded and part-paid bets don't count. A high win rate can still lose money: likely bets pay little." />} />
                {/* not when every bet is one that never gets a closing price: it read "—" for good (Dec 31) */}
                {rows.some((r) => !byHand(r.market_id) && kalshiGrades(r.market_id) === null) && <Stat label="Beat the closing price" value={beat.of ? `${formatCount(beat.n)} of ${plural(beat.of, "bet")}` : DASH}
                  info={<InfoTip label="What beating the closing price means" text={`You beat the closing price when you paid less than the price just before the market closed.${s.avg_clv === null ? "" : ` On average: ${pro ? edge(s.avg_clv) : ret(clvRel)}.`}`} />} />}
              </div>
              {!rows.some((r) => r.result !== null)
                ? <p className={`${card} p-5 text-sm text-muted`}>Charts appear once a bet settles.</p>
                : moreOpen && <JournalCharts rows={rows} />}
              <PnlSplit rows={rows} total={s.pnl} />
            </>
          )}
          {more}
        </div>
      </details>
      {foot}
      </>}
      {adding && <AddBet onClose={() => setAdding(false)} stake={profile.default_stake_usd} />}
      <EditDialog row={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

/** Profit by sport (or kind of bet) and by topic as plain tables; each ends with a Total row equal to the Profit / loss tile. */
function PnlSplit({ rows, total }: { rows: JournalEntry[]; total: number }) {
  const sports = useMemo(() => breakdown(rows, "sport"), [rows]);
  const topics = useMemo(() => breakdown(rows, "topic"), [rows]);
  if (!sports.length) return null;
  const table = (title: string, id: string, g: typeof sports) => (
    <section data-testid={id} className={`${card} p-5`} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="font-semibold">{title}</h2>
      <table className="mt-3 w-full text-sm">
        <thead className="text-left text-xs text-muted"><tr><th className="py-1 font-medium">Name</th><th className="py-1 text-right font-medium">Settled bets</th><th className="py-1 text-right font-medium">Profit / loss</th></tr></thead>
        <tbody className="divide-y divide-border">
          {g.map((x) => (
            <tr key={x.key}><td className="py-2">{x.label}</td><td className="py-2 text-right text-muted">{formatCount(x.bets)}</td>
              <td className="py-2 text-right font-medium">{money(x.pnl, true)}</td></tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t border-border font-semibold"><td className="py-2">Total</td><td className="py-2 text-right text-muted">{formatCount(g.reduce((a, x) => a + x.bets, 0))}</td><td className="py-2 text-right" data-testid={`${id}-total`}>{money(total, true)}</td></tr></tfoot>
      </table>
    </section>
  );
  // only sports bets, as most people's are: both tables were the same one, twice (Dec 30)
  const same = JSON.stringify(sports.map((g) => [g.label, g.bets, g.pnl])) === JSON.stringify(topics.map((g) => [g.label, g.bets, g.pnl]));
  return <div className={`grid gap-4 ${same ? "" : "md:grid-cols-2"}`}>{table(splitTitle(rows), "pnl-sport", sports)}{!same && table("Topic totals", "pnl-topic", topics)}</div>;
}

const RESULT_TEXT: Record<Result | "open", string> = { won: "Won", lost: "Lost", void: "Refunded", split: "Part paid", open: "Open" };
const PILL: Record<Result | "open", string> = {
  open: "border-accent-border text-accent", won: "border-positive/40 text-positive", lost: "border-negative/40 text-negative",
  void: "border-border text-muted", split: "border-border text-muted",
};

/** One bet, one simple card (same shape as the Today cards): title, chance and payout as logged, stake → payout, a status pill, one action. */
const rowTitle = (r: JournalEntry) => (!r.question ? r.market_id
  : r.market_id.startsWith(OWN_BET_PREFIX) ? r.question
  : r.outcome && !r.market_id.startsWith(KALSHI_ID_PREFIX) && !/^combo\b/i.test(r.question) ? loggedTitle(r.question, r.outcome, r.side_index, r.niche)
    // a bet from a file that doesn't name its side: the bet's own name (Dec 24: "Lakers to beat Celtics: Side 1")
    : r.outcome ? kalshiTitle(r.question, r.outcome) : r.side_index === 0 ? r.question : `${r.question} (the other side)`);

/** A bet no site grades is marked by its own Yes / No, so this button only edits it. */
const editName = (r: JournalEntry) => (r.result === null && !byHand(r.market_id) ? "Mark result" : "Edit");

function BetList({ rows, tz, onEdit }: { rows: JournalEntry[]; tz: string; onEdit: (r: JournalEntry) => void }) {
  const remove = (r: JournalEntry) => { if (confirm(`Remove this bet on “${rowTitle(r)}”?`)) void getRepo().journal.remove(r.id); };
  // a bet typed in by hand has no site to settle it, so its card asks (Dec 24: it took Mark result, a choice of five, then Save)
  const mark = (r: JournalEntry, result: "won" | "lost") => void getRepo().journal.update(r.id, { result, pnl_usd: pnl(r, result), settled_at: new Date().toISOString() });
  if (!rows.length) return null;
  return (
    <ul className="grid grid-cols-1 gap-3">
      {rows.map((r) => {
        const state = r.result ?? "open";
        // the chance as the bet's own card prints it: never "0%" / "100%", and a Kalshi price exactly as Kalshi quotes it (63.7%), audit Dec 12
        const chance = r.model_win_prob !== null ? chancePct(r.model_win_prob) : r.market_id.startsWith(KALSHI_ID_PREFIX) ? kalshiPct(r.price) : chancePct(r.price);
        const pays = betPays(r);
        const title = rowTitle(r);
        const made = r.result === null ? null : r.pnl_usd ?? pnl(r, r.result);   // an imported bet may come without its profit: the totals above count it, its card said nothing (Dec 29)
        return (
          <li key={r.id} data-testid="my-bet" data-state={state} className="relative flex min-w-0 flex-col gap-1.5 rounded-[18px] border border-border bg-surface px-4 pb-1.5 pt-3.5">
            <div className="flex items-start justify-between gap-3">
              <h3 className="line-clamp-5 min-w-0 break-words text-[17px] font-semibold leading-snug text-text">
                {hasPage(r.market_id) ? <Link href={`/m/${encodeURIComponent(r.market_id)}?side=${r.side_index}`} className="after:absolute after:inset-0 after:rounded-[18px] after:content-['']">{title}<LinkPending /></Link> : title}
              </h3>
              <span data-testid="bet-status" className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${PILL[state]}`}>{RESULT_TEXT[state]}</span>
            </div>
            <p className="text-[15px] text-soft">
              {/* a typed bet has no chance of ours, and its price is only what it pays */}{(hasPage(r.market_id) || r.market_id.startsWith(KALSHI_PARLAY_PREFIX)) && <><span className="font-semibold text-text">{chance} chance</span> · </>}{pays !== null && <>pays <span className="font-bold text-accent">{kalshiMultText(pays)}</span></>}
            </p>
            <p className="text-[15px] font-semibold tabular-nums text-text">
              {cash(stake(r))} → {toCent(r.shares)}
              {made !== null && <span data-testid="bet-net" className={`ml-2 inline-block font-bold ${made > 0 ? "text-positive" : made < 0 ? "text-negative" : "text-muted"}`}>{net(made)}</span>}
            </p>
            {r.note && <p data-testid="bet-note" className="line-clamp-3 whitespace-pre-line break-words text-[13px] text-muted">{r.note}</p>}
            {r.result === null && byHand(r.market_id) && (
              <div data-testid="did-it-win" className="flex items-center gap-2 pt-1 text-[15px] text-soft">
                <span className="mr-auto">Did it win?</span>
                <button type="button" className={`${btn} min-w-20 justify-center`} onClick={() => mark(r, "won")} aria-label={`It won: ${title}`}>Yes</button>
                <button type="button" className={`${btn} min-w-20 justify-center`} onClick={() => mark(r, "lost")} aria-label={`It lost: ${title}`}>No</button>
              </div>
            )}
            <div className="relative z-10 flex items-center justify-between gap-2 text-xs text-muted">
              <span>{r.result === null ? "Logged" : "Settled"} {day(r.result === null ? r.placed_at : r.settled_at ?? r.placed_at, tz)}</span>
              {/* their padding reaches into the card's own: at 375 px "Mark result" broke in two (Dec 30) */}
              <span className="-mr-3 flex whitespace-nowrap">
                <button type="button" className={btnGhost} onClick={() => onEdit(r)} aria-label={`${editName(r)}: bet on ${title}`}>{editName(r)}</button>
                <button type="button" className={btnGhost} onClick={() => remove(r)} aria-label={`Remove bet on ${title}`}>Remove</button>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function EditDialog({ row, onClose }: { row: JournalEntry | null; onClose: () => void }) {
  // the two amounts "Add a bet" asks for. A listed bet asked for its "Price paid, %" here, which nobody had typed or could work a payout into (Dec 29)
  const [back, setBack] = useState<number | null>(null);
  const [ownBack, setOwnBack] = useState(false);   // they typed the payout: a corrected amount leaves it alone. Emptied, it follows again
  const [amount, setAmount] = useState<number | null>(null);   // dollars, what the bettor paid: nobody types shares
  const [result, setResult] = useState<Result | "open">("open");
  const [note, setNote] = useState("");
  // filled in the same render the dialog opens: from an effect it opened empty for a moment, and the price landed in what was being typed (Dec 23)
  const [filled, setFilled] = useState<JournalEntry | null>(null);
  const [saving, setSaving] = useState(false);   // the box closes on the tap; a failed save brings it back with everything typed still in it
  const shown = useRef(row);
  useEffect(() => { shown.current = row; }, [row]);
  if (row !== filled) {
    setFilled(row);
    setSaving(false);
    setOwnBack(false);
    if (row) { setAmount(+stake(row).toFixed(2)); setBack(+row.shares.toFixed(2)); setResult(row.result ?? "open"); setNote(row.note ?? ""); }
  }
  const own = !!row?.market_id.startsWith(OWN_BET_PREFIX);
  const was = row ? { amount: +stake(row).toFixed(2), back: +row.shares.toFixed(2) } : null;
  const follows = !own && !ownBack && !!row && stake(row) > 0;   // a listed bet's payout follows a corrected amount, as in Add a bet, until they type their own
  const same = !!was && amount === was.amount && back === was.back;   // only the result or the note changed: the bet stays as it was
  const setBet = (a: number | null) => { setAmount(a); if (follows && a) setBack(+((a * row.shares) / stake(row)).toFixed(2)); };
  const valid = same || (amount !== null && amount > 0 && amount <= 1e6 && back !== null && back > amount && back <= 1e8);
  // why Save is off: it only went grey (Dec 25). Add a bet and Log this bet already say
  const why = valid ? null
    : !(amount !== null && amount > 0 && amount <= 1e6) ? "Enter the amount you bet, up to $1,000,000."
    : (back ?? 0) > 1e8 ? "Enter up to $100,000,000 for what you get back."
    : "What you get if it wins should be more than you bet.";
  const save = async () => {
    if (!row || !valid || amount === null || back === null) return;
    const feeAt = (p: number) => (row.price > 0 && row.price < 1 ? (row.fee / (row.price * (1 - row.price))) * p * (1 - p) : 0);   // same fee rate, new price
    const p = priceFrom(amount / back, feeAt);
    const base = same ? { price: row.price, shares: row.shares, fee: row.fee }
      : follows ? { price: row.price, shares: (amount * row.shares) / stake(row), fee: row.fee }   // only the amount changed: the same price
      : { price: p, shares: back, fee: amount / back - p };
    const r = result === "open" ? null : result;
    setSaving(true);
    try {
      await getRepo().journal.update(row.id, {
        ...base, note: note.trim() || null, result: r, pnl_usd: r ? pnl(base, r, splitWorth(row)) : null,
        settled_at: r ? (row.settled_at ?? new Date().toISOString()) : null,
        model_edge: row.model_win_prob === null ? row.model_edge : row.model_win_prob - base.price - base.fee,
      });
      if (shown.current === row) onClose();   // not a bet opened meanwhile
    } catch (e) {
      if (shown.current === row) setSaving(false);
      throw e;   // SaveFailed says why
    }
  };
  return (
    <Dialog open={row !== null && !saving} onClose={() => { if (!saving) onClose(); }} title="Edit bet">{/* hidden while saving also says "closed" */}
      {row && (
        <>
          <p className="text-sm text-muted">{rowTitle(row)}</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">You bet<NumberInput value={amount} onChange={setBet} prefix="$" min={0} ariaLabel="How much you bet, in dollars" /></label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">You get if it wins<NumberInput value={back} onChange={(v) => { setOwnBack(v !== null); setBack(v); }} prefix="$" min={0} ariaLabel="What you get back if it wins, in dollars" /></label>
          </div>
          {why && <p role="status" className="text-[13px] text-muted">{why}</p>}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted">Result</span>
            <Segmented label="Result" value={result} onChange={setResult}
              options={[{ value: "open", label: "Open" }, { value: "won", label: "Won" }, { value: "lost", label: "Lost" }, { value: "void", label: "Refunded" }, { value: "split", label: row.result === "split" ? "Part paid" : "Split 50/50" }]} />
          </div>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">Note<textarea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} rows={2} className={input} /></label>
          <div className="flex justify-between gap-2">
            <button type="button" className={btnDanger} onClick={() => { if (!confirm(`Delete this bet on “${rowTitle(row)}”? It can't be undone.`)) return; void getRepo().journal.remove(row.id); onClose(); }}>Delete</button>
            <div className="flex gap-2">
              <button type="button" className={btn} onClick={onClose}>Cancel</button>
              <button type="button" className={btnPrimary} onClick={save} disabled={!valid}>Save</button>
            </div>
          </div>
        </>
      )}
    </Dialog>
  );
}
