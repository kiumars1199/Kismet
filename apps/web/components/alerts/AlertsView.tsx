"use client";
// /alerts (F-11 demo): rule list, rule editor dialog, Inbox tab, dev-only "Run now".
// /alerts?market=<id>&side=<i> opens the editor pre-filled for that market (the drawer's "Alert me").
// /alerts?filters=<screener query> offers "Current filters" as a view. /alerts?tab=inbox opens the inbox.
// #23/#64 (Marc, Nov 20): delivery is said plainly. The open tab checks every 2 minutes (bell + browser notification);
// email is the server cron (/api/alerts/run daily, /api/alerts/run/soon every 10 minutes), paid plans only, never in demo.
import { shortBet } from "@/lib/shortBet";
import { LinkPending } from "@/components/shell/LinkPending";
import { cutLine, foundLine, useBetSearch } from "@/components/search/useBetSearch";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { softNav } from "@/lib/softNav";
import { useEffect, useState } from "react";
import { useOnce } from "@/lib/useOnce";
import { runAlertsNow } from "@/components/alerts/AlertRunner";
import { InboxList, markAllRead, useInbox } from "@/components/alerts/Inbox";
import { MorningEmail } from "@/components/alerts/MorningEmail";
import { PushToggle } from "@/components/alerts/PushToggle";
import { useOverBets, watchesBet } from "@/components/alerts/useOverBets";
import { Dialog, NumberInput, PageTitle, Segmented, Switch, Tabs, btn, btnGhost, btnPrimary, card, input } from "@/components/kit";
import { KIND_LABEL, onceADay } from "@/lib/alerts";
import { addPhone, ALERTS_PER_DAY, newTarget, PRESETS, presetOf, presetRow, startChannels, type Preset } from "@/lib/alerts-presets";
import { fetchMarket } from "@/lib/api";
import type { CheckHit } from "@/lib/check/kalshi-find";
import { fullTitle } from "@/lib/card";
import { KALSHI_ID_PREFIX, kalshiSideText, kalshiTitle } from "@/lib/kalshiHome";
import { ago, formatCount, price, ret } from "@/lib/format";
import { parse } from "@/lib/filters/url";
import { askPermission } from "@/lib/notify";
import { can as tierCan, useEntitlements } from "@/lib/entitlements";
import { currentMe } from "@/lib/me";
import { track } from "@/lib/telemetry";
import { together } from "@/lib/together";
import { DEMO_MODE, getRepo } from "@/lib/repo";
import { useCollection, useStoreState } from "@/lib/repo/hooks";
import { StoreNotice } from "@/components/auth/StoreNotice";
import { QuotaExceeded, SignedOut } from "@/lib/repo/supabase";
import type { AlertChannel, AlertRule } from "@/lib/repo/types";
import type { Market } from "@/lib/types";
import { alertQuery } from "@/lib/presets";
import { allViews, viewById } from "@/lib/views";

const DEV = process.env.NODE_ENV !== "production";
const DEMO = DEMO_MODE;   // demo runs alerts in the tab; "Run now" is a local test aid
/** How alerts are delivered, said once (#23/#64). While it is closed: the server checks (vercel.json crons). */
export const TAB_TEXT = "Get told when something happens with your bets.";
export const EMAIL_TEXT = "In the bell here, by email or on your phone.";

/** Which channels a rule uses, in words: "inbox", "inbox + notification + email" (the editor's own word for browser and phone). */
export function channelWords(channels: readonly AlertChannel[]): string {
  return ["inbox", ...(channels.includes("push") ? ["notification"] : []), ...(channels.includes("email") ? ["email"] : [])].join(" + ");
}

/** Turns one channel on or off and leaves the others as they are. */
export function toggleChannel(channels: readonly AlertChannel[], ch: AlertChannel, on: boolean): AlertChannel[] {
  const rest = channels.filter((c) => c !== ch);
  return on ? [...rest, ch] : rest;
}

/** The bet an alert is about, in its card's words: this side's, never the other's. */
export const betName = (m: Market, side: 0 | 1 | null): string => {
  const s = m.sides[side ?? m.best.side_index] ?? m.best;
  return shortBet(m.id.startsWith(KALSHI_ID_PREFIX) ? kalshiTitle(m.question, s.outcome) : fullTitle(m, s), 80);
};
/** What a price alert starts on: 2 points under this side's price now, so it waits for a drop. null: no price on it. */
/** The lowest price an alert can wait for. A bet already there gets no target filled in: it said "alert you right away: pick a lower one", and there is none (Dec 31). */
const LOWEST = 0.01;
export const targetFor = (m: Market, side: 0 | 1 | null): number | null => {
  const ask = (m.sides[side ?? m.best.side_index] ?? m.best).ask;
  return ask > LOWEST && ask < 1 ? Math.max(LOWEST, Math.round((ask - 0.02) * 100) / 100) : null;
};

/** An alert keeps a copy of its list's filters. When that list is gone (a saved view since deleted, or "Current filters", which was only ever that day's), the
 *  editor offers the copy under its old name: Save found no list by that id and did nothing at all (Dec 29). */
const KEPT = "kept";
const keptName = (query: unknown): string => (query as { _view_name?: string } | null)?._view_name ?? "The filters it was made with";

type Draft = Omit<AlertRule, "id" | "created_at" | "last_fired_at"> & { id?: string; view_id: string };

/** Does the plan get email and phone alerts? Read when an alert is made, not when the page was drawn. Until /api/me answers it is the plan the server put
 *  on the page (<body data-tier>): reading "not known yet" as Free saved a fast tap's alert with both off, for good (Dec 23). */
export const emailNow = (): boolean => {
  const tier = currentMe()?.tier ?? document.body.dataset.tier;
  return !DEMO && (tier === "pro" || tier === "premium") && tierCan(tier, "alerts");
};
/** `email`: the plan gets email and phone alerts, so a new rule starts with both on (one tap turns either off). */
const blank = (email = false): Draft => ({
  name: "", enabled: true, kind: "preset_match", query: null, market_id: null, side_index: null, threshold: 1,
  channels: startChannels(email), webhook_url: null, cooldown_minutes: 60, quiet_hours: null, view_id: "builtin:best",
});

/** The plain-language line under each rule (exported for tests). */
export function describe(r: AlertRule): string {
  const q = r.query as { _view_name?: string } | null;
  switch (r.kind) {
    case "preset_match": return `When a new bet fits “${q?._view_name ?? "a view"}”${(r.threshold ?? 1) > 1 ? ` · up to ${r.threshold} at once` : ""}`;
    case "market_price": return `When the price is ${price(r.threshold)} or lower`;
    case "edge_change": return `When the estimated return goes above or below ${ret(r.threshold)}`;
    case "closing_soon": return `When ${r.market_id ? "this bet" : "any bet in My list"} closes in ${r.threshold === 1 ? "an hour" : `${r.threshold ?? 6} hours`} or less`;
    case "big_trade": return `When someone bets $10,000 or more on ${r.market_id ? "this bet" : "a Polymarket bet you saved or have an alert on"} · checked about every 30 minutes`;
    case "weekly_results": return "Your record from the bets you logged, every Monday";
    case "settled": return r.market_id ? "When this bet is decided" : "When a bet you placed, saved or have an alert on is decided";
  }
}

/** One alert type's switch. The first time it is turned on its alert is made: it shows on at once, and a second tap before the save is
 *  answered doesn't make another. */
function PresetSwitch({ p, rule }: { p: Preset; rule: AlertRule | undefined }) {
  const [making, setMaking] = useState(false);
  const make = useOnce(async () => {
    setMaking(true);
    try { await getRepo().alert_rules.insert(presetRow(p, emailNow())); } finally { setMaking(false); }
  });
  return <Switch label={p.title} checked={making || !!rule?.enabled} onChange={(on) => { if (rule) void getRepo().alert_rules.update(rule.id, { enabled: on, ...(on && emailNow() ? addPhone(rule) : null) }); else void make(); }} />;
}

export function AlertsView({ iphone = false }: { iphone?: boolean }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const allRules = useCollection("alert_rules");
  // your own rules; the five toggles above manage the preset ones. Newest first: a new alert landed at the end, under all the others, and was at the top after a reload (Dec 30)
  const rules = allRules.filter((r) => !presetOf(r)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const store = useStoreState();
  const { can, known } = useEntitlements();
  // Nov 21 (Q): Free sees a short upgrade note, never a blank page. Before the plan is known the note is in the page but shown only when the
  // server says Free (<body data-tier=free>), so the page does not grow by ~100 px when /api/me answers (T-wt2g, CLS 0.12 at 390).
  const freeNote = !DEMO && (known ? !can("alerts") : true);
  // Free has no alerts (its limit is 0, lib/entitlements.ts; Pricing says so too): nothing here offers one the server would refuse.
  // freeHide: the same before /api/me answers, by the server's own <body data-tier>.
  const locked = !DEMO && known && !can("alerts"), freeHide = known ? "" : "[[data-tier=free]_&]:hidden";
  const email = !DEMO && can("alerts");   // the server cron emails paid plans only
  // Until /api/me answers, what only paid plans see is already in the page and shown by CSS when the server says the plan is Pro or Premium
  // (<body data-tier>), so neither the email sentence nor the Phone alerts card pushes the page down when the plan arrives (T-wt2g).
  const paidHint = "hidden [[data-tier=pro]_&]:inline [[data-tier=premium]_&]:inline";
  /** Phone alerts were just turned on: the switches already on send there too. */
  const phoneOn = () => { for (const r of allRules) { const patch = addPhone(r); if (patch) void getRepo().alert_rules.update(r.id, patch); } };
  const { events, unread } = useInbox();
  const [tab, setTab] = useState<"rules" | "inbox">(params.get("tab") === "inbox" ? "inbox" : "rules");
  /** The tab is in the address: Back from an alert's bet opened "Alerts you made", not the inbox it was tapped in (Dec 29). */
  const showTab = (t: "rules" | "inbox") => {
    setTab(t);
    const p = new URLSearchParams(window.location.search);
    if (t === "inbox") p.set("tab", t); else p.delete("tab");
    softNav(p.size ? `${pathname}?${p}` : pathname, { replace: true });
  };
  const [draft, setDraft] = useState<Draft | null>(null);
  const [runMsg, setRunMsg] = useState<string | null>(null);
  const filters = params.get("filters");
  const overBets = useOverBets(rules, tab === "rules" && store === "ready");
  const isOver = (r: AlertRule) => watchesBet(r) && overBets.has(r.market_id!);
  const over = rules.filter(isOver);
  const [clearing, setClearing] = useState(false);
  const removeOver = async () => {
    if (!confirm(`Remove ${over.length === 1 ? "the 1 alert" : `the ${formatCount(over.length)} alerts`} on bets that have started, closed or are no longer listed?`)) return;
    setClearing(true);
    try { await together(over, 100, (r) => getRepo().alert_rules.remove(r.id)); } finally { setClearing(false); }
  };

  // Drawer's "Alert me": pre-fill a price alert for that market once, then drop the params.
  useEffect(() => {
    const id = params.get("market");
    if (!id) return;
    const side = params.get("side") === "1" ? 1 : params.get("side") === "0" ? 0 : null;
    let here = true;
    const open = (d: Draft) => {
      if (!here) return;
      // The address first, and at once (Dec 28): the window's own step in the history was added to the old address when the site was slow to
      // answer router.replace, and the first Back after making an alert then only went from /alerts to /alerts?market=…: nothing happened.
      const p = new URLSearchParams(window.location.search);
      p.delete("market"); p.delete("side");
      softNav(p.size ? `${pathname}?${p}` : pathname, { replace: true });
      setDraft(d);
    };
    fetchMarket(id).then(({ market: m }) => {
      const on = side ?? m.best.side_index;
      open({ ...blank(emailNow()), kind: "market_price", name: betName(m, on), market_id: m.id, side_index: on, threshold: targetFor(m, on), view_id: "" });
    }, () => open({ ...blank(emailNow()), kind: "market_price", market_id: id, side_index: side, threshold: null, view_id: "" }));
    return () => { here = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const presets = useCollection("presets");
  const edit = (r: AlertRule) => {
    const of = (r.query as { _view?: string } | null)?._view;
    setDraft({ ...r, view_id: r.kind !== "preset_match" ? "" : of && viewById(of, presets) ? of : KEPT });
  };
  const runNow = async () => {
    setRunMsg("Checking…");
    const n = await runAlertsNow();
    setRunMsg(n ? `${n} new alert${n === 1 ? "" : "s"}.` : "No new alerts.");
  };

  // min-h-[100svh]: the page grows as the account's rules and plan arrive; the footer stays below the first screen, so it never jumps (T-wt2g)
  return (
    <div className="mx-auto flex min-h-[100svh] max-w-5xl flex-col gap-6">
      <PageTitle title="Alerts" sub={<>{TAB_TEXT}{email ? ` ${EMAIL_TEXT}` : !DEMO && !known ? <span className={paidHint}>{` ${EMAIL_TEXT}`}</span> : null}</>}>
        {(DEV || DEMO) && <button type="button" className={btn} onClick={runNow} title="Demo and development only">Run now</button>}
        {!locked && <button type="button" className={`${btnPrimary} ${freeHide}`} onClick={() => setDraft({ ...blank(emailNow()), view_id: filters ? "current" : "builtin:best" })}>New alert</button>}
      </PageTitle>
      {runMsg && <p role="status" className="-mt-3 text-sm text-muted">{runMsg}</p>}
      {freeNote && (
        <p data-testid="alerts-free-note" className={`${card} -mt-2 px-4 py-3 text-sm text-muted ${known ? "" : "hidden [[data-tier=free]_&]:block"}`}>
          Alerts come with Pro. These are the ones you can turn on, by email and on your phone.{" "}
          <Link href="/pricing" onClick={() => track("upgrade_clicked", { feature: "alerts" })} className="font-medium text-accent hover:underline">See plans<LinkPending late /></Link>
        </p>
      )}
      {(DEMO || can("push") || !known) && (
        <div className={known ? "contents" : "hidden [[data-tier=pro]_&]:contents [[data-tier=premium]_&]:contents"}><PushToggle onTurnedOn={phoneOn} iphone={iphone} /></div>
      )}
      <section aria-label="Alert types" data-testid="alert-presets" className={`${card} divide-y divide-border`}>
        {PRESETS.map((p) => {
          const rule = allRules.find((r) => presetOf(r) === p.id);
          return (
            <div key={p.id} className="flex min-h-16 items-center gap-3 px-4 py-2">
              <span className="flex min-w-0 flex-1 flex-col"><span className="font-semibold">{p.title}</span><span className="text-[13px] text-faint">{p.sub}</span></span>
              {!locked && <span className={freeHide}><PresetSwitch p={p} rule={rule} /></span>}
            </div>
          );
        })}
        <p data-testid="alerts-cap" className="px-4 py-3 text-[13px] text-faint">Max {ALERTS_PER_DAY} alerts a day, so we never spam you. While Kismet is open, we check every 2 minutes. While it&apos;s closed, saved bets about every 10 minutes and new bets once a day.</p>
      </section>
      {!DEMO && <MorningEmail />}
      <Tabs label="Alerts" value={tab} onChange={showTab} tabs={[{ value: "rules", label: rules.length ? `Alerts you made (${rules.length})` : "Alerts you made" }, { value: "inbox", label: unread ? `Inbox (${formatCount(unread)} new)` : "Inbox" }]} />

      {tab === "rules" ? (
        !rules.length && store !== "ready" ? (
          <div className={`${card} px-6 py-3`}><StoreNotice what="your alerts" /></div>
        ) : !rules.length ? (
          <div className={`${card} flex flex-col items-start gap-3 p-6`}>
            <h2 className="text-lg font-semibold">No alerts of your own yet</h2>
            <p className="max-w-xl text-sm text-muted">{locked ? "With Pro you can also make your own" : "Flip a switch above, or make your own"}: when a new bet matches one of your saved views, a price hits your target, or a saved bet is about to close.</p>
            {!locked && <button type="button" className={`${btnPrimary} ${freeHide}`} onClick={() => setDraft(blank(emailNow()))}>Create an alert</button>}
          </div>
        ) : (
          <>
          {over.length > 0 && !clearing && (
            <button type="button" data-testid="remove-over-alerts" onClick={() => void removeOver()} className={`${btn} self-start`}>Remove alerts on finished bets · {formatCount(over.length)}</button>
          )}
          <ul className={`${card} divide-y divide-border`}>
            {rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <Switch label={`${r.name} enabled`} checked={r.enabled} onChange={(v) => void getRepo().alert_rules.update(r.id, { enabled: v })} />
                <div className="min-w-0 flex-1 basis-60">
                  <div className={`line-clamp-2 break-words font-medium ${r.enabled ? "" : "text-muted"}`}>{r.name}</div>
                  <div className="text-sm text-muted">{isOver(r) ? "This bet has started, closed or is no longer listed, so this alert won't go off." : describe(r)}</div>
                  <div className="text-xs text-muted">{KIND_LABEL[r.kind]} · {onceADay(r) ? "at most once a day" : `at most every ${r.cooldown_minutes} min`} · {channelWords(r.channels)}{r.last_fired_at ? ` · last alert ${ago(Date.parse(r.last_fired_at) / 1000)}` : ""}</div>
                </div>
                <div className="ml-auto flex gap-1">
                  <button type="button" className={btnGhost} onClick={() => edit(r)}>Edit</button>
                  <button type="button" className={btnGhost} onClick={() => confirm(`Delete the alert “${r.name}”?`) && void getRepo().alert_rules.remove(r.id)}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
          </>
        )
      ) : (
        <section aria-label="Inbox" className={`${card} overflow-hidden`}>
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="text-sm text-muted">Last {events.length} alert{events.length === 1 ? "" : "s"}</span>
            <button type="button" onClick={() => void markAllRead()} disabled={!unread} className="-my-3 -mr-2 inline-flex min-h-11 items-center px-2 text-sm text-accent-hover hover:underline disabled:text-muted disabled:no-underline">Mark all read</button>
          </div>
          <InboxList events={events} />
        </section>
      )}
      <RuleEditor draft={locked ? null : draft} filters={filters} email={email} onClose={() => setDraft(null)} />
    </div>
  );
}

/** With no bet picked, what each alert follows (lib/alerts.ts). "Closes soon" said "or have alerts on" and only ever followed My list, and nothing said the
 *  $10,000 alert can't see Kalshi bets, the ones most people save (Dec 29). */
const WHICH_BET: Partial<Record<AlertRule["kind"], string>> = {
  closing_soon: "Which bet (leave empty for every bet in My list)",
  settled: "Which bet (leave empty for every bet you placed, saved or have alerts on)",
  big_trade: "Which Polymarket bet (leave empty for every one you saved or have alerts on). Kalshi bets can't be watched for this.",
};

/** Kalshi bets have no estimated return and no big-bet feed, so those two alerts would never fire for one (lib/alerts.ts). */
const takesKalshi = (k: AlertRule["kind"]) => k !== "edge_change" && k !== "big_trade";
const isKalshi = (id: string | null) => !!id?.startsWith(KALSHI_ID_PREFIX);

function MarketPicker({ current, side, kalshi, onPick }: { current: Market | null; side: 0 | 1 | null; kalshi: boolean; onPick: (h: CheckHit) => void }) {
  const [q, setQ] = useState("");
  const found = useBetSearch(q, kalshi), line = foundLine(found);
  return (
    <div className="flex flex-col gap-2">
      {current && <p className="rounded-input border border-accent-border bg-accent-bg px-3 py-2 text-sm text-accent-soft">{betName(current, side)}</p>}
      {/* Return only puts the keyboard away: it saved the alert around it, with no bet picked for "Closing soon" and with the old bet for a price (Dec 28) */}
      <input type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={120}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!e.nativeEvent.isComposing) e.currentTarget.blur(); } }}
        className={input} placeholder={current ? "Search to change the bet" : "Search a team, city or topic"} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search bets" />
      {line && <p className="text-sm text-muted">{line}</p>}
      {found !== "failed" && !!found?.length && (
        <ul className="max-h-48 overflow-y-auto rounded-input border border-border">
          {found.map((h) => (
            <li key={`${h.id}|${h.side_index}`}>
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => { onPick(h); setQ(""); }}>
                <span>{h.question}</span><span className="shrink-0 text-xs text-muted">{h.outcome}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {cutLine(found) && <p className="text-sm text-muted">{cutLine(found)}</p>}
    </div>
  );
}

function RuleEditor({ draft, filters, email, onClose }: { draft: Draft | null; filters: string | null; email: boolean; onClose: () => void }) {
  const presets = useCollection("presets");
  const { tier } = useEntitlements();
  const bigTradeOk = !DEMO && tier === "premium";   // F16: Premium only; the server withholds the feed from other plans too
  const [d, setD] = useState<Draft>(blank());
  const [market, setMarket] = useState<Market | null>(null);   // the chosen bet: its sides, its name and its price now
  const current = market?.id === d.market_id ? market : null;   // never the bet chosen before it
  const [auto, setAuto] = useState("");   // the name we filled in from the bet: it follows the bet until the user types their own
  const [lost, setLost] = useState<string | null>(null);   // the chosen bet that did not load: the form asked for a price and never said of what (Dec 25)
  const [closed, setClosed] = useState(false);   // the bet asked for is not listed any more: "Try again" could never bring it (Dec 31)
  const [again, setAgain] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);   // said in this window: the page's own "couldn't save" line sits behind it
  useEffect(() => { if (draft) { setD(draft); setAuto(draft.id ? "" : draft.name); setFailed(null); setClosed(false); } }, [draft]);
  useEffect(() => {
    setLost(null);
    if (!d.market_id) return;
    setClosed(false);
    const id = d.market_id, ac = new AbortController();
    fetchMarket(d.market_id, { signal: ac.signal }).then(({ market: m }) => {
      if (ac.signal.aborted) return;
      setMarket(m);
      if (again) setD((x) => (x.market_id === m.id && !x.name ? { ...x, name: betName(m, x.side_index) } : x));   // it had no name while its bet was missing
      setD((x) => (x.market_id === m.id && x.kind === "market_price" && x.threshold === null ? { ...x, threshold: targetFor(m, x.side_index) } : x));
    }, (e: unknown) => {
      if (ac.signal.aborted) return;
      if (!/HTTP 404/.test(String(e))) return setLost(id);
      setClosed(true);
      setD((x) => (x.id || x.market_id !== id ? x : { ...x, market_id: null }));   // a new alert picks another; one already made keeps its bet
    });
    return () => ac.abort();
  }, [d.market_id, again]);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const ours = !d.name || d.name === auto || (!!current && d.name === betName(current, d.side_index));   // not a name they typed (an alert opened to edit too)
  /** The other side is another bet: its own name and price (Dec 25: the alert kept the first side's name while it watched the second). */
  const pickSide = (side: 0 | 1) => {
    if (side === (d.side_index ?? 0)) return;
    const n = current && ours ? betName(current, side) : d.name;
    set({ side_index: side, name: n, ...(d.kind === "market_price" && current ? { threshold: targetFor(current, side) } : {}) });
    if (ours) setAuto(n);
  };
  const nowAsk = current ? (current.sides[d.side_index ?? current.best.side_index] ?? current.best).ask : 0;
  const views = [...(draft?.view_id === KEPT ? [{ id: KEPT, name: keptName(draft.query) }] : []), ...(filters ? [{ id: "current", name: "Current filters" }] : []), ...allViews(presets)];
  const needsMarket = d.kind === "market_price" || d.kind === "edge_change";
  const valid = (d.kind === "preset_match" ? !!d.view_id : true) && (!needsMarket || (!!d.market_id && d.threshold != null)) && d.cooldown_minutes >= 1;
  // why Create is off: it stood grey with no word of what was missing (Dec 25)
  const why = valid ? null : needsMarket && !d.market_id ? "Pick a bet first." : needsMarket && d.threshold == null ? `Enter a ${d.kind === "market_price" ? "price" : "number"} to watch for.` : d.kind === "preset_match" && !d.view_id ? "Pick a list to watch first." : null;

  const save = useOnce(async () => {
    if (!valid) return;
    let query: AlertRule["query"] = null;
    let name = d.name.trim();
    if (d.kind === "preset_match") {
      const v = d.view_id === KEPT ? { id: null, name: keptName(d.query), state: null } : d.view_id === "current" ? { id: "current", name: "Current filters", state: parse(filters ?? "") } : viewById(d.view_id, presets);
      if (!v) return;
      query = v.state ? { ...alertQuery(v.state), _view: v.id, _view_name: v.name } : d.query;
      name ||= v.name;
    }
    name ||= KIND_LABEL[d.kind];
    const row = {
      name, enabled: d.enabled, kind: d.kind, query, market_id: d.kind === "preset_match" ? null : d.market_id,
      side_index: d.kind === "preset_match" ? null : d.side_index, threshold: d.threshold,
      channels: d.channels, webhook_url: null, cooldown_minutes: d.cooldown_minutes, quiet_hours: d.quiet_hours,
    };
    setFailed(null);
    try {
      if (d.id) await getRepo().alert_rules.update(d.id, { ...row, ...(draft ? newTarget(draft, d.threshold) : null) });
      else await getRepo().alert_rules.insert({ ...row, last_fired_at: null });
    } catch (e) {
      return setFailed(e instanceof SignedOut ? null /* the site-wide line says so, with Log in */ : e instanceof QuotaExceeded ? `${e.message} Delete one first.` : "Couldn't save that. Check your connection and try again.");
    }
    onClose();
  });

  const toggleBrowser = async (on: boolean) => {
    setD((x) => ({ ...x, channels: toggleChannel(x.channels, "push", on) }));
    if (on) await askPermission();   // only on this user action, never on page load
  };

  const kindDefaults: Record<AlertRule["kind"], Partial<Draft>> = {
    preset_match: { threshold: 1, view_id: d.view_id || "builtin:best" }, market_price: { threshold: null }, edge_change: { threshold: 5 }, closing_soon: { threshold: 6 }, settled: { threshold: null }, big_trade: { threshold: null }, weekly_results: { threshold: null },
  };

  return (
    <Dialog open={draft !== null} onClose={onClose} title={d.id ? "Edit alert" : "New alert"}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted">Alert me when</span>
          <Segmented label="Alert kind" value={d.kind} onChange={(k) => set({ kind: k, ...kindDefaults[k], ...(k === "market_price" && current ? { threshold: targetFor(current, d.side_index) } : {}), ...(isKalshi(d.market_id) && !takesKalshi(k) ? { market_id: null, side_index: null, name: ours ? "" : d.name } : {}) })}
            options={(Object.keys(KIND_LABEL) as AlertRule["kind"][]).filter((k) => k !== "weekly_results" && (k !== "edge_change" || draft?.kind === "edge_change") && (k !== "big_trade" || bigTradeOk || d.kind === "big_trade")).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
        </div>

        {d.kind === "preset_match" && (
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
              Which bets
              <select className={input} value={d.view_id} onChange={(e) => set({ view_id: e.target.value })}>
                {views.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </label>
        )}

        {d.kind !== "preset_match" && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted">{WHICH_BET[d.kind] ?? "Which bet"}</span>
            <MarketPicker current={current} side={d.side_index} kalshi={takesKalshi(d.kind)} onPick={(h) => { const n = shortBet(h.question, 80); set({ market_id: h.id, side_index: h.side_index, ...(d.kind === "market_price" && h.id !== d.market_id ? { threshold: null } : {}), name: ours ? n : d.name }); setAuto(n); }} />
            {closed && <p role="alert" className="text-sm text-muted">{d.id ? "This bet" : "That bet"} isn&apos;t open any more. Search for another one above.</p>}
            {lost === d.market_id && d.market_id && <p role="alert" className="text-sm text-muted">{d.name || "That bet"} didn&apos;t load. <button type="button" onClick={() => setAgain((n) => n + 1)} className="-my-3 min-h-11 font-semibold text-accent-hover underline">Try again</button></p>}
            {d.market_id && (
              <Segmented label="Side" value={String(d.side_index ?? 0)} onChange={(v) => pickSide(v === "1" ? 1 : 0)}
                options={(current?.sides.map((s) => isKalshi(current.id) ? kalshiSideText(current.question, s.outcome) : s.outcome) ?? ["Yes", "No"]).map((s, i) => ({ value: String(i), label: s }))} />
            )}
          </div>
        )}

        {d.kind === "market_price" && (
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            Tell me when the price is this or lower
            <NumberInput ariaLabel="Target price, as a percent" value={d.threshold === null ? null : +(d.threshold * 100).toFixed(1)} onChange={(v) => set({ threshold: v === null ? null : Math.min(0.99, Math.max(LOWEST, v / 100)) })} suffix="%" min={1} />
            {nowAsk > 0 && nowAsk < 1 && <span data-testid="price-now" className="font-normal">It&apos;s {price(nowAsk)} now.{nowAsk <= LOWEST ? " An alert can't go below 1%, so there is no drop to wait for." : d.threshold !== null && d.threshold >= nowAsk ? " This would alert you right away: pick a lower one to wait for a drop." : ""}</span>}
          </label>
        )}
        {d.kind === "edge_change" && (
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            Tell me when it goes above or below
            <NumberInput ariaLabel="Estimated return level in percent" value={d.threshold} onChange={(v) => set({ threshold: v })} suffix="%" />
          </label>
        )}
        {d.kind === "closing_soon" && (
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            How many hours before
            <NumberInput ariaLabel="Hours before close" value={d.threshold} onChange={(v) => set({ threshold: v === null ? null : Math.min(720, Math.max(1, v)) })} min={1} />
          </label>
        )}


        <div className="flex flex-col gap-3 rounded-inner border border-border p-3">
          <div className="flex items-center justify-between gap-3 text-sm"><span>In the bell on Kismet</span><span className="text-muted">Always on</span></div>
          <div className="flex items-center justify-between gap-3 text-sm"><span>Notification<span className="block text-xs text-muted">While Kismet is open, and on every device with alerts turned on</span></span><Switch label="Notification" checked={d.channels.includes("push")} onChange={toggleBrowser} /></div>
          {email && <div className="flex items-center justify-between gap-3 text-sm"><span>Email<span className="block text-xs text-muted">Even when Kismet is closed</span></span><Switch label="Email" checked={d.channels.includes("email")} onChange={(v) => setD((x) => ({ ...x, channels: toggleChannel(x.channels, "email", v) }))} /></div>}
          {d.id && <div className="flex items-center justify-between gap-3 text-sm"><span>Alert is on</span><Switch label="Alert is on" checked={d.enabled} onChange={(v) => set({ enabled: v })} /></div>}
        </div>

        {/* Dec 24: these stood in everyone's way; what they start on is right for most (one bet at a time, at most one an hour) */}
        <details data-testid="alert-more" className="-my-1">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent-hover">More options</summary>
          <div className="flex flex-col gap-3 pt-1">
            {d.kind === "preset_match" && (
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
              How many bets at most in one alert
              <NumberInput ariaLabel="Max alerts per check" value={d.threshold} onChange={(v) => set({ threshold: v === null ? null : Math.min(10, Math.max(1, Math.round(v))) })} min={1} />
            </label>
            )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            Name (optional)
            <input className={input} value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} placeholder="We name it for you" />
          </label>
          {/* once a day whatever it says (lib/alerts.ts restsADay): no box that does nothing */}
          {!onceADay(d) && <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            Then wait this many minutes before the next one
            <NumberInput ariaLabel="Cooldown in minutes" value={d.cooldown_minutes} onChange={(v) => set({ cooldown_minutes: Math.min(10_080, Math.max(1, Math.round(v ?? 60))) })} min={1} />
          </label>}
        </div>
          </div>
        </details>

        {failed && <p role="alert" className="text-sm text-warning">{failed}</p>}
        {why && <p role="status" data-testid="alert-why" className="text-right text-[13px] text-muted">{why}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btn} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={!valid}>{d.id ? "Save" : "Create alert"}</button>
        </div>
      </form>
    </Dialog>
  );
}
