"use client";
// "Add a bet" on My bets (Dec 24): the only way in was "I placed this" on a bet Kismet lists. Find the bet by a team or game and its result fills in by
// itself; a parlay, or a bet we don't have, is typed in and marked won or lost by hand. Two amounts anyone knows: what you bet, what you get back.
import { useEffect, useRef, useState } from "react";
import { Dialog, NumberInput, btn, btnPrimary, input } from "@/components/kit";
import { moreHits } from "@/lib/check/moreHits";
import type { CheckSearchResponse } from "@/app/api/check/search/route";
import { fetchMarket } from "@/lib/api";
import { betQuote } from "@/lib/betFigures";
import { feePerShare } from "@/lib/calc";
import { betFeeRate } from "@/lib/execution";
import { cash } from "@/lib/format";
import { OWN_BET_PREFIX, priceFrom } from "@/lib/journal";
import { KALSHI_ID_PREFIX, kalshiFee } from "@/lib/kalshiId";
import { hitPays, kalshiMultText } from "@/lib/mult";
import { getRepo, type JournalEntry } from "@/lib/repo";
import { QuotaExceeded, SignedOut } from "@/lib/repo/supabase";
import { useBackCloses } from "@/lib/backCloses";
import { useOnce } from "@/lib/useOnce";
import { fetchEnds } from "@/lib/fetchEnds";

const cents2 = (x: number) => Math.round(x * 100) / 100;
type Hit = CheckSearchResponse["markets"][number];
type Picked = Pick<JournalEntry, "market_id" | "side_index" | "outcome" | "question" | "category" | "niche"> & { title: string; side: string; pays: number | null; fee_mult?: number; rate?: number };
const own = (question: string): Picked => ({ market_id: `${OWN_BET_PREFIX}${crypto.randomUUID()}`, side_index: 0, outcome: null, question, category: null, niche: null, title: question, side: "", pays: null });

export function AddBet({ onClose, stake }: { onClose: () => void; stake: number }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ q: string; list: Hit[] | null } | null>(null);   // list null: the search failed
  const [picked, setPicked] = useState<Picked | null>(null);
  const [name, setName] = useState("");
  const [bet, setBet] = useState<number | null>(stake);
  const [back, setBack] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const ownBack = useRef(false);   // they typed what their app pays: a corrected amount put our own figure over it (Dec 25). Emptied, ours comes back
  const step1 = () => { reading.current = null; setNote(""); setPicked(null); };
  useBackCloses(!!picked, step1);   // the edge swipe does what the form's own Back does
  const words = q.trim();
  useEffect(() => {
    if (words.length < 2) return setHits(null);
    const ac = new AbortController();
    const t = setTimeout(() => {
      fetchEnds(`/api/check/search?${new URLSearchParams({ q: words.slice(0, 120), kalshi: "1" })}`, { signal: ac.signal })
        .then((r) => (r.ok ? (r.json() as Promise<CheckSearchResponse>) : Promise.reject(new Error(String(r.status)))))
        .then((j) => setHits({ q: words, list: j.markets }), () => { if (!ac.signal.aborted) setHits({ q: words, list: null }); });
    }, 150);
    return () => { clearTimeout(t); ac.abort(); };
  }, [words]);

  // The form opens on the tap, with what the search already said (Dec 29: nothing moved until the server answered, a second or more on a slow phone).
  // The bet itself follows: its price now goes in unless they typed their own, and Save waits for it.
  const reading = useRef<Promise<Picked | null> | null>(null), betNow = useRef(bet);
  betNow.current = bet;
  const pick = (h: Hit) => {
    setNote("");
    const shown = { ...own(h.question), market_id: h.id, side_index: h.side_index, side: h.outcome, pays: h.pays };
    const fill = (pays: number | null) => { if (!ownBack.current) setBack(pays && betNow.current ? cents2(betNow.current * pays) : null); };
    ownBack.current = false;
    setPicked(shown);
    fill(h.pays);
    const read: Promise<Picked | null> = fetchMarket(h.id).then(({ market: m }) => {
      const s = m.sides[h.side_index];
      // the price just read for this bet: the search's was the last scan's (Dec 26)
      return s ? { ...shown, market_id: m.id, outcome: s.outcome, question: m.question, category: m.category, niche: m.niche, pays: betQuote(m, s).pays ?? h.pays, fee_mult: m.fee_mult, rate: betFeeRate(s, m.category) } : null;
    }).catch(() => null);
    reading.current = read;
    void read.then((full) => {
      if (reading.current !== read) return;   // Back, or another bet, since
      if (!full) { step1(); return setNote("Couldn't open that bet. Try again, or type it yourself."); }
      setPicked(full);
      fill(full.pays);
    });
  };
  const isOwn = !!picked?.market_id.startsWith(OWN_BET_PREFIX);
  const title = isOwn ? name.trim() : picked?.title ?? "";
  const valid = !!picked && !!title && bet !== null && back !== null && bet > 0 && bet <= 1e6 && back > bet && back <= 1e8;
  const save = useOnce(async () => {
    if (!picked || !valid) return;
    setNote("Saving…");
    const read = reading.current, full = isOwn ? picked : await read;
    if (!full || reading.current !== read) return;   // it couldn't be opened (said where it is read), or they went Back meanwhile
    const { title: _t, side: _s, pays: _p, fee_mult, rate = 0, ...row } = full;
    const fee = isOwn ? () => 0 : full.market_id.startsWith(KALSHI_ID_PREFIX) ? (p: number) => kalshiFee(p, fee_mult) : (p: number) => feePerShare(p, rate);
    const price = priceFrom(bet! / back!, fee);
    try {
      await getRepo().journal.insert({
        ...row, question: isOwn ? title : row.question, price, fee: bet! / back! - price, shares: back!, placed_at: new Date().toISOString(),
        model_win_prob: null, model_edge: null, closing_price: null, result: null, settled_at: null, pnl_usd: null, tags: [], note: null,
      });
      onClose();
    } catch (e) { setNote(e instanceof SignedOut ? "" /* the site-wide line says so, with Log in */ : e instanceof QuotaExceeded ? e.message : "Couldn't save that. Check your connection and try again."); }
  });

  return (
    <Dialog open onClose={onClose} title="Add a bet">
      {!picked ? (
        <>
          <input type="search" autoFocus data-first enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={120} value={q} onChange={(e) => setQ(e.target.value)}
            aria-label="Find the bet you placed" placeholder="Search a team or game" className={`${input} min-h-14 text-[17px]`} />
          {hits?.list && hits.list.length > 0 && (
            <ul aria-label="Bets found" className="flex flex-col gap-2">
              {hits.list.map((h) => (
                <li key={h.id + h.side_index}>
                  <button type="button" data-testid="add-bet-hit" onClick={() => pick(h)} className="flex min-h-14 w-full flex-col items-start justify-center rounded-input border border-border px-4 py-2 text-left hover:border-accent-border hover:bg-raised">
                    <span className="text-[15px] font-semibold text-text">{h.question}</span>
                    <span className="text-[13px] text-muted">{h.outcome}{h.pays ? ` · pays ${hitPays(h)} now` : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hits?.list && moreHits(hits.list.length) && <p className="text-sm text-muted">{moreHits(hits.list.length)}</p>}
          {hits && hits.q === words && !hits.list?.length && <p role="status" className="text-sm text-muted">{hits.list ? "No open bet matches that. You can type it yourself." : "Couldn't search. Check your connection, or type it yourself."}</p>}
          <button type="button" className={`${btn} min-h-14 w-full justify-center`} onClick={() => { setNote(""); setName(words); setBack(null); reading.current = null; ownBack.current = false; setPicked(own(words)); }}>It&apos;s a parlay, or I can&apos;t find it</button>
        </>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          {isOwn ? (
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">What did you bet on?
              <input autoFocus value={name} maxLength={300} onChange={(e) => setName(e.target.value)} placeholder="Lakers and Celtics to win" className={input} />
            </label>
          ) : <p className="text-[15px] font-semibold text-text">{title}<span className="block text-[13px] font-normal text-muted">{picked.side}</span></p>}
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">You bet<NumberInput value={bet} onChange={(v) => { setBet(v); if (picked.pays && v && !ownBack.current) setBack(cents2(v * picked.pays)); }} prefix="$" min={0} ariaLabel="How much you bet, in dollars" /></label>
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-muted">You get if it wins<NumberInput value={back} onChange={(v) => { ownBack.current = v !== null; setBack(v); }} prefix="$" min={0} ariaLabel="What you get back if it wins, in dollars" /></label>
          </div>
          <p className="text-[13px] text-muted">
            {bet !== null && bet > 1e6 ? "Enter up to $1,000,000 for what you bet." : back !== null && back > 1e8 ? "Enter up to $100,000,000 for what you get back." : bet !== null && back !== null && bet > 0 && back <= bet ? "What you get if it wins should be more than you bet." : <>The total your {isOwn ? "app" : "bet"} pays back, your {bet ? cash(bet) : "bet"} included.{valid && <> That&apos;s <span className="font-bold text-accent">{kalshiMultText(1 / (bet! / back!)) /* worked out as its saved card does: 62.525 read 62.52x here and 62.53x there */}</span>.</>}</>}
            {" "}{isOwn ? "You'll mark it won or lost yourself." : "We'll fill in the result when it's over."}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn} onClick={step1}>Back</button>
            <button type="submit" className={btnPrimary} disabled={!valid}>Save</button>
          </div>
        </form>
      )}
      {note && <p role="status" className="text-sm text-muted">{note}</p>}
    </Dialog>
  );
}
