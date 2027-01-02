"use client";
// My list (docs/05 F-09): saved markets with today's numbers, "since saved", status, note + target price
// (target price = a market_price alert rule), bulk remove. Rows open the market drawer.
import { shortBet } from "@/lib/shortBet";
import { LinkPending } from "@/components/shell/LinkPending";
import { ClosesLine } from "@/components/clock";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { betHref, opensPage } from "@/components/market/drawer";
import { fetchRow, type StoreMarket } from "@/lib/api";
import { DASH, betLine, formatCount, pct, price, ret, timeIsStart } from "@/lib/format";
import { newTarget, startChannels } from "@/lib/alerts-presets";
import { fullTitle, loggedTitle, sideLabel } from "@/lib/card";
import { DEMO_MODE } from "@/lib/config";
import { getRepo, type AlertRule, type WatchlistItem } from "@/lib/repo";
import { together } from "@/lib/together";
import { useWhileWatched } from "@/lib/online";
import { kalshiGapLine } from "@/lib/kalshiChance";
import { KALSHI_ID_PREFIX, kalshiChancePct, kalshiPaysText, kalshiPct, kalshiSideText, kalshiTitle } from "@/lib/kalshiHome";
import { useCollection, useStoreState } from "@/lib/repo/hooks";
import { StoreNotice } from "@/components/auth/StoreNotice";
import { useEntitlements } from "@/lib/entitlements";
import { AddToList } from "./AddToList";
import { WatchStar, type WatchSnapshot } from "./WatchStar";
import { kalshiLogTarget, LogBetButton } from "@/components/journal/LogBetButton";
import { sideChance } from "@/lib/betFigures";

// undefined = loading; "gone" = the server says the market no longer exists (404); "error" = any other failure
type Live = StoreMarket | "gone" | "error" | undefined;
/** Only a 404 means the market is gone. 403, 429, 5xx and network errors are "Couldn't load, retry". */
export const failureKind = (e: unknown): "gone" | "error" => (e instanceof Error && /HTTP 404$/.test(e.message) ? "gone" : "error");
const SOON_H = 24;

export function status(m: Live, snap: WatchSnapshot | null): { label: string; tone: string } {
  const closesAt = m && m !== "gone" && m !== "error" ? m.closes_at : snap?.closes_at;
  if (m === "error" && !(closesAt !== undefined && closesAt * 1000 <= Date.now())) return { label: "Couldn't load", tone: "text-warning bg-muted-bg" };
  // a game that has begun: "Started", as its own page says (Dec 28). Kalshi goes on taking bets while it is played, so "Closed" was wrong
  if (m === "gone" || (closesAt !== undefined && closesAt * 1000 <= Date.now())) return { label: m && typeof m === "object" && timeIsStart(m) ? "Started" : "Closed", tone: "text-muted bg-muted-bg" };
  if (closesAt !== undefined && closesAt * 1000 - Date.now() < SOON_H * 3600e3) return { label: m && typeof m === "object" && timeIsStart(m) ? "Starting soon" : "Closing soon", tone: "text-warning bg-muted-bg" };
  return { label: "Open", tone: "text-accent-soft bg-accent-bg" };
}

/** Its time, live or as saved, is known and past: the start for a game (the venue may still trade it, Kismet does not follow it), else the close. Without one ("no longer listed") the row keeps its alert box, so a target can still be cleared. */
export function isClosed(m: Live, snap: Pick<WatchSnapshot, "closes_at"> | null, now = Date.now()): boolean {
  const at = m && m !== "gone" && m !== "error" ? m.closes_at : snap?.closes_at;
  return at !== undefined && at * 1000 <= now;
}

/** The saved bet in the words its card and My bets use, not the venue's raw question (Dec 23). A bet that is gone is named from what was saved. */
export function savedTitle(kalshi: boolean, m: StoreMarket | null, s: StoreMarket["best"] | null, snap: Pick<WatchSnapshot, "question" | "outcome"> | null, side: 0 | 1): string {
  const question = m?.question ?? snap?.question, outcome = s?.outcome ?? snap?.outcome;
  if (!question) return "Bet no longer listed";
  if (!outcome) return question;
  return kalshi ? kalshiTitle(question, outcome) : m && s ? fullTitle(m, s) : loggedTitle(question, outcome, side, null);
}

/** "price 68→71%" */
function since(snap: WatchSnapshot, ask: number, roi: number, kalshi: boolean): string {
  if (kalshi) {   // Kalshi's own price, to the digit it shows; the return is our model's, which has no say here
    const a = kalshiPct(snap.ask), b = kalshiPct(ask);
    return a === b ? "No change since saved" : `Since saved: price ${a.replace("%", "")}→${b}`;
  }
  const p0 = price(snap.ask), p1 = price(ask), r0 = ret(snap.roi_pct), r1 = ret(roi);
  if (p0 === p1 && r0 === r1) return "No change since saved";
  return `Since saved: price ${p0.replace("%", "")}→${p1}`;
}

/** The price alert on this saved bet, one that is on first. The row read its own copy of the target (Dec 25): an alert deleted or switched off on
 *  Alerts still said "Alert on" here, one made there did not show, and typing the same price again did nothing. */
export const targetRule = (rules: AlertRule[], marketId: string, side: 0 | 1): AlertRule | undefined => {
  const mine = rules.filter((r) => r.kind === "market_price" && r.market_id === marketId && r.side_index === side);
  return mine.find((r) => r.enabled) ?? mine[0];
};

/** The alert's name: the server takes 80 characters, so a long bet's name gives way and the price stays. A third of the bets were longer: their
 *  target could never be saved, and the page said to check the connection (Dec 25). */
export function targetName(question: string, threshold: number): string {
  const end = `: price at ${price(threshold)} or lower`, room = 80 - end.length;
  return shortBet(question, room) + end;
}

/** What was typed in the alert box, as a percent with at most one decimal. The dot was dropped (Dec 27), so 7.5 was kept as 75 and the alert went
 *  off at once; Kalshi has such prices. Many phones' number keys have a comma where others have a dot. */
export function typedPercent(text: string): string {
  const [whole = "", ...rest] = text.replace(/,/g, ".").replace(/[^\d.]/g, "").split(".");
  return whole.slice(0, 2) + (rest.length ? `.${rest.join("").slice(0, 1)}` : "");
}

/** What an alert can wait for: 1% to 99%, as the alert form keeps it. */
const outOfRange = (percent: number) => !(percent >= 1 && percent <= 99);

async function setTarget(item: WatchlistItem, percent: number | null, question: string, sideIndex: 0 | 1) {
  const repo = getRepo();
  const threshold = percent === null ? null : percent / 100;
  const save = () => repo.watchlist.update(item.id, { target_price: threshold });
  const rule = targetRule(await repo.alert_rules.list(), item.market_id, sideIndex);
  if (threshold === null) { if (rule) await repo.alert_rules.remove(rule.id); return save(); }
  const name = targetName(question, threshold);
  // the alert first: a refused one (the plan's limit) must not leave this row saying "Alert on"
  // Dec 23: these only reached the bell inside Kismet. A rule from before that (["inapp"], which nobody can pick) gets the usual channels too.
  const channels = startChannels(!DEMO_MODE);
  if (rule) await repo.alert_rules.update(rule.id, { threshold, name, enabled: true, ...newTarget(rule, threshold), ...(rule.channels.join() === "inapp" ? { channels } : {}) });
  else await repo.alert_rules.insert({
    kind: "market_price", market_id: item.market_id, side_index: sideIndex, threshold, enabled: true, name,
    channels, query: null, webhook_url: null, cooldown_minutes: 60, quiet_hours: null, last_fired_at: null,
  });
  return save();
}

function Row({ item, live, selected, onSelect, onRetry }: { item: WatchlistItem; live: Live; selected: boolean; onSelect: (on: boolean) => void; onRetry: () => void }) {
  const params = useSearchParams();
  const { can, known } = useEntitlements();
  const locked = known && !can("alerts");   // Free has no alerts: the box used to say "Alert on" for one the server had refused (Dec 23)
  const snap = item.snapshot as WatchSnapshot | null;
  const m = live && live !== "gone" && live !== "error" ? live : null;
  const sideIndex = (item.side_index ?? snap?.saved_side ?? m?.best.side_index ?? 0) as 0 | 1;
  const s = m ? m.sides[sideIndex] ?? m.best : null;
  const kalshi = item.market_id.startsWith(KALSHI_ID_PREFIX);
  const quoted = !!s && (!kalshi || !!s.xvenue);   // Kalshi has no seller on this side right now: no price to show
  const plain = m?.question ?? snap?.question;
  const outcome = s?.outcome ?? snap?.outcome;
  // nothing kept about it and no answer yet: not "no longer listed", which its alert would then have been named after (Dec 25)
  const question = !live && !snap?.question ? "Loading this bet…" : savedTitle(kalshi, m, s, snap, sideIndex);
  const st = status(live, snap);
  const closed = isClosed(live, snap);   // over: no live numbers, and no alert that could never go off (Dec 23)
  const label = s && !kalshi ? sideChance(s) : null;
  const gap = kalshi && m && s && quoted ? kalshiGapLine(m, s) : null;   // a price nobody buys at is not a chance: the bet's own page says so, and here it read "Chance to win 40%" (Jan 1)
  // Kalshi's title often ends with the side itself ("Gold price: Above 3000"): not written a second time under it (Dec 26)
  const side = kalshi && plain && outcome ? kalshiSideText(plain, outcome) : null;
  const twice = side !== null && [": ", "? "].some((gap) => question.toLowerCase().endsWith(gap + side.toLowerCase()));   // "Top US Netflix Show this week? Emily in Paris" (Dec 31)
  const closes = m && !closed ? <ClosesLine at={m.closes_at} start={timeIsStart(m)} /> : null;
  const [draft, setDraft] = useState<string | null>(null);   // null: the box shows the note as it is, also one written on another device since
  const note = draft ?? item.note ?? "";
  const saveNote = () => {
    if (draft === null) return;
    const done = () => setDraft((t) => (t === draft ? null : t));   // not over what was typed meanwhile; refused, the words stay in the box
    if ((draft.trim() || null) === item.note) return done();
    void getRepo().watchlist.update(item.id, { note: draft.trim() || null }).then(done);   // SaveFailed says why
  };
  const rule = targetRule(useCollection("alert_rules"), item.market_id, sideIndex);
  const [typed, setTyped] = useState<string | null>(null);   // null: the box shows the alert as it is
  const target = typed ?? (rule?.threshold == null ? "" : String(+(rule.threshold * 100).toFixed(1)));

  // an alert goes off when the price drops to it: a number at or over today's price does so at once (the alert form says so too)
  const already = !!s && quoted && !outOfRange(Number(target)) && Number(target) / 100 >= s.ask && (typed !== null || (!!rule?.enabled && !rule.last_fired_at));

  const refused = typed !== null && typed.trim() !== "" && outOfRange(Number(typed));

  const saveTarget = () => {
    if (typed === null) return;
    const done = () => setTyped((t) => (t === typed ? null : t));   // not over a number typed meanwhile
    const n = typed.trim() === "" ? null : Number(typed);
    if (n !== null && outOfRange(n)) return;   // the box says why; what was typed stays in it (Dec 30: it vanished without a word)
    if (n === null ? !rule : rule?.enabled && rule.threshold === n / 100) return done();
    setTarget(item, n, question, sideIndex).finally(done);   // SaveFailed says why
  };

  return (
    <li data-row data-market-id={item.market_id} className="rounded-card border border-border bg-surface p-4 focus-within:border-accent-border md:p-5">
      <div className="flex items-start gap-3">
        <label className="-ml-2.5 -mt-2.5 flex size-11 flex-none cursor-pointer items-center justify-center">{/* 44 px hit area */}
          <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label={`Select ${question}`}
            className="size-5 accent-[var(--accent)]" />
        </label>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* the name has the card's width: beside the status it was 100 px wide on an iPhone, four to seven lines of two words (Dec 30) */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-3">
              <Link href={betHref(item.market_id, item.side_index ?? undefined, "", params)} scroll={opensPage(betHref(item.market_id, undefined, ""))} className="min-w-0 font-semibold leading-snug hover:text-accent-hover">
                {question}{kalshi && <LinkPending late />}
              </Link>
              <div className="-mr-2.5 -mt-2.5 flex-none"><WatchStar marketId={item.market_id} side={item.side_index ?? undefined} /></div>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className={`flex-none rounded-full px-2.5 py-1 text-xs ${st.tone}`}>{st.label}</span>
              {(!twice || closes) && <p className="text-sm text-muted">
                {twice ? null : kalshi ? side ?? outcome ?? DASH : closed ? sideLabel(s ?? { outcome: outcome ?? DASH }) : s ? betLine(s) : snap?.outcome ? `Saved: ${snap.outcome}` : DASH}
                {label && !closed && <> · {label}</>}
                {closes && <>{!twice && " · "}{closes}</>}
              </p>}
              {live === "error" && (
                <button type="button" onClick={onRetry} className="min-h-11 rounded-input border border-border px-3 text-xs text-soft hover:border-accent-border hover:text-accent-hover">
                  Retry
                </button>
              )}
            </div>
          </div>

          {closed ? (
            <p data-testid="closed-row" className="text-sm text-soft">This bet has closed, or its game has started.{snap && <> The price was {kalshi ? kalshiPct(snap.ask) : price(snap.ask)} when you saved it.</>}</p>
          ) : (
          <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
            {!gap && <div>
              <div className="text-xs text-muted">Chance to win</div>
              <div className="font-heading text-2xl font-bold tabular-nums text-accent">{live === undefined ? "…" : !quoted ? DASH : kalshi ? kalshiChancePct(s!) : pct(s?.win_prob)}</div>
            </div>}
            <dl className="flex gap-6 text-sm tabular-nums">
              {kalshi ? <>
                <div><dt className="text-xs text-muted">Kalshi price</dt><dd>{quoted ? kalshiPct(s!.ask) : DASH}</dd></div>
                <div><dt className="text-xs text-muted">Pays</dt><dd className="text-accent">{quoted ? kalshiPaysText(s!.ask, m?.fee_mult) : DASH}</dd></div>
              </> : <>
                <div><dt className="text-xs text-muted">Price</dt><dd>{pct(s?.ask)}</dd></div>
              </>}
            </dl>
            {snap && s && quoted && <p className="text-sm text-soft">{since(snap, s.ask, s.roi_pct, kalshi)}</p>}
            {gap && <p data-testid="list-gap" className="basis-full text-sm text-text">{gap}</p>}
          </div>
          )}

          <div className="flex flex-wrap gap-3 border-t border-border pt-3">
            <label className="flex min-w-0 flex-1 basis-56 items-center gap-2 text-sm text-muted">
              Note
              <input value={note} onChange={(e) => setDraft(e.target.value)} maxLength={280} placeholder="Why you saved it"
                onBlur={saveNote}
                className="min-h-11 min-w-0 flex-1 rounded-input border border-border bg-input px-3 py-2 text-text placeholder:text-muted focus:border-accent focus:outline-none" />
            </label>
            {closed || (!live && !snap?.question) ? null /* no name yet to call its alert by */ : locked ? <Link href="/pricing" className="flex min-h-11 items-center text-sm text-accent hover:underline">Price alerts come with Pro<LinkPending late /></Link> : <label className="flex items-center gap-2 text-sm text-muted">
              Alert me at
              <span className="flex min-h-11 items-center rounded-input border border-border bg-input pr-3 focus-within:border-accent">
                <input inputMode="decimal" value={target} onChange={(e) => setTyped(typedPercent(e.target.value))}
                  onBlur={saveTarget} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  placeholder="—" aria-describedby={`t-${item.id}`}
                  className="w-16 bg-transparent px-3 py-2 text-right text-text tabular-nums placeholder:text-muted focus:outline-none" />
                <span aria-hidden="true">%</span>
              </span>
              or lower
              <span id={`t-${item.id}`} className="sr-only">Target price as a percent, 1% to 99%. We alert you when the price drops to it.</span>
            </label>}
            {!closed && !locked && refused && <span role="status" data-testid="target-range" className="flex min-h-11 items-center text-xs text-warning">Not saved: enter a number from 1 to 99.</span>}
            {!closed && !locked && already && <span data-testid="target-already" className="flex min-h-11 items-center text-xs text-muted">It&apos;s {kalshi ? kalshiPct(s!.ask) : price(s!.ask)} now, so this alerts you right away.</span>}
            {!closed && !locked && rule && (rule.enabled ? <span className="flex min-h-11 items-center text-xs text-accent-softer" aria-live="polite">Alert on</span>
              : <span className="flex min-h-11 items-center gap-2 text-xs text-muted">Alert off <button type="button" onClick={() => void getRepo().alert_rules.update(rule.id, { enabled: true })} aria-label={`Turn on the alert: ${question}`} className="min-h-11 px-1 text-sm font-semibold text-accent hover:underline">Turn on</button></span>)}
            {/* saved, then placed: My bets was only reachable from the bet's own page (Dec 24). Nothing on Free, as everywhere */}
            {!closed && m && s && quoted && (kalshi ? <LogBetButton target={kalshiLogTarget(m, s)} price={s.ask} /> : <LogBetButton market={m} side={sideIndex} />)}
          </div>
        </div>
      </div>
    </li>
  );
}

/** Dec 25: every visit asked for every saved bet again, ended ones too, and the server answers 60 a minute: with 20 saved, a fourth look within the
 *  minute said "Couldn't load" on all of them. An answer is kept for a minute; an older one is on screen while its new one loads. */
const kept = new Map<string, { at: number; m: StoreMarket }>();
const FRESH_MS = 60_000, SHOW_MS = 10 * 60_000;
const keptFor = (id: string, ms: number) => { const k = kept.get(id); return k && Date.now() - k.at < ms ? k.m : undefined; };
/** Over for two days by its saved time: not asked for. Sooner than that a postponed game can still have a new one. */
const LONG_OVER_MS = 48 * 3600e3;
const longOver = (snap: Pick<WatchSnapshot, "closes_at"> | null) => isClosed(undefined, snap, Date.now() - LONG_OVER_MS);

/** Between two looks at the saved bets' prices while the page is on screen. */
export const LIST_LOOK_MS = 60_000;
const kalshiAt = (m: Live) => (m && typeof m === "object" ? Math.max(0, ...m.sides.map((s) => s.xvenue?.at ?? 0)) : 0);
/** The answer to show: when Kalshi didn't answer our server it sends the last crawl's price, which can be older than the one on screen. The newer one stays. */
export const newerOf = (had: Live, m: StoreMarket): StoreMarket =>
  had && typeof had === "object" && m.id.startsWith(KALSHI_ID_PREFIX) && kalshiAt(m) > 0 && kalshiAt(m) < kalshiAt(had) ? had : m;

export function MyList() {
  const items = useCollection("watchlist");
  const store = useStoreState();
  const sorted = useMemo(() => [...items].sort((a, b) => b.created_at.localeCompare(a.created_at)), [items]);
  const [live, setLive] = useState<Record<string, Live>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const ids = [...new Set(items.filter((i) => !longOver(i.snapshot as WatchSnapshot | null)).map((i) => i.market_id))].sort().join(",");

  /** `keep`: asked again behind what is on screen, so a failure leaves that there */
  const load = (id: string, signal?: AbortSignal, keep = false) =>
    fetchRow(id).then(
      (got) => {
        const m = newerOf(kept.get(id)?.m, got);
        kept.set(id, { at: Date.now(), m });
        if (!signal?.aborted) setLive((l) => ({ ...l, [id]: m }));
      },
      (e) => !signal?.aborted && setLive((l) => ({ ...l, [id]: keep && l[id] && failureKind(e) !== "gone" ? l[id] : failureKind(e) })),
    );
  const retry = (id: string) => {
    setLive((l) => ({ ...l, [id]: undefined }));
    load(id);
  };

  useEffect(() => {
    if (!ids) return;
    const ac = new AbortController();
    const have: Record<string, Live> = {};
    for (const id of ids.split(",")) {
      const m = keptFor(id, SHOW_MS);
      if (m) have[id] = m;
      if (!keptFor(id, FRESH_MS)) void load(id, ac.signal, !!m);
    }
    setLive((l) => ({ ...have, ...l }));
    return () => ac.abort();
  }, [ids]);

  // Dec 26: the prices stayed as they were when the page opened, until 10 minutes away from it. "Bet on Kalshi" and back a moment later still showed the old one.
  useWhileWatched(() => Promise.all(ids.split(",").map((id) => load(id, undefined, true))), LIST_LOOK_MS, { on: !!ids });

  // Bets that are over pile up, and each had to be ticked to go (Dec 24). Only those whose time is known and past; "no longer listed" stays the person's call.
  const over = sorted.filter((i) => isClosed(live[i.market_id], i.snapshot as WatchSnapshot | null));
  const [clearing, setClearing] = useState(false);
  const removeOver = async () => {
    if (!confirm(`Remove ${over.length === 1 ? "the 1 bet" : `the ${formatCount(over.length)} bets`} that ${over.length === 1 ? "has" : "have"} started or closed? My bets is not changed.`)) return;
    setClearing(true);
    try { await together(over, 100, (i) => getRepo().watchlist.remove(i.id)); } finally { setClearing(false); }
  };
  const chosen = sorted.filter((i) => selected.has(i.id));
  const rules = useCollection("alert_rules");
  // Dec 29: "Select all" and one tap here emptied the list, notes and saved prices with it, with no question and no way back
  const removeSelected = async () => {
    const one = chosen.length === 1, noted = chosen.some((i) => i.note);
    const alerting = chosen.some((i) => targetRule(rules, i.market_id, (i.side_index ?? (i.snapshot as WatchSnapshot | null)?.saved_side ?? 0) as 0 | 1)?.enabled);
    if (!confirm(`Remove ${one ? "this bet" : `these ${formatCount(chosen.length)} bets`} from My list${noted ? `, with ${one ? "its note" : "their notes"}` : ""}?${alerting ? ` ${one ? "Its price alert stays" : "Their price alerts stay"} on until you turn ${one ? "it" : "them"} off in Alerts.` : ""}`)) return;
    const repo = getRepo();
    await together(chosen, 100, (i) => repo.watchlist.remove(i.id));
    setSelected(new Set());
  };

  return (
    // a screen of its own, before and after the list loads: the foot of the page was in view and jumped when it landed (Dec 25)
    <section className="mx-auto flex min-h-[85svh] max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">My list</h1>
          <p className="mt-2 text-muted">{items.length ? `${formatCount(items.length)} saved. Kalshi prices update every minute.` : "Bets you saved, and how they moved since."}</p>
        </div>
        {items.length > 0 && (
          <div className="flex items-center gap-3 text-sm">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-muted">
              <input type="checkbox" className="size-5 accent-[var(--accent)]"
                checked={chosen.length === items.length} onChange={(e) => setSelected(e.target.checked ? new Set(items.map((i) => i.id)) : new Set())} />
              Select all
            </label>
            <button type="button" onClick={removeSelected} disabled={!chosen.length}
              className="min-h-11 rounded-input border border-border px-3.5 py-2 text-soft hover:border-negative hover:text-negative disabled:opacity-40 disabled:hover:border-border disabled:hover:text-soft">
              Remove{chosen.length ? ` ${formatCount(chosen.length)}` : ""}
            </button>
          </div>
        )}
      </header>

      {(items.length > 0 || store === "ready") && <AddToList />}

      {items.length === 0 && store !== "ready" ? <StoreNotice what="your list" /> : items.length === 0 ? (
        <div className="flex flex-col items-start gap-4 rounded-card border border-dashed border-border p-8">
          <h2 className="text-xl font-semibold">Nothing saved yet</h2>
          <p className="max-w-prose text-muted">
            Search above and tap the star, or tap the star on any bet you see. We keep the price from the moment you saved it, so you can see how it moved, and you can set a price to be alerted at.
          </p>
          <Link href="/" className="inline-flex min-h-11 items-center rounded-input bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover">Go to Today<LinkPending late /></Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {over.length > 0 && !clearing && (
            <li><button type="button" data-testid="remove-over" onClick={() => void removeOver()} className="min-h-11 rounded-input border border-border px-4 text-sm font-medium text-soft hover:border-accent-border">
              Remove finished bets · {formatCount(over.length)}
            </button></li>
          )}
          {sorted.map((i) => (
            <Row key={i.id} item={i} live={live[i.market_id]} selected={selected.has(i.id)} onRetry={() => retry(i.market_id)}
              onSelect={(on) => setSelected((s) => { const n = new Set(s); if (on) n.add(i.id); else n.delete(i.id); return n; })} />
          ))}
        </ul>
      )}
    </section>
  );
}
