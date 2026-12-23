"use client";
// /alerts (F-11 demo): rule list, rule editor dialog, Inbox tab, dev-only "Run now".
// /alerts?market=<id>&side=<i> opens the editor pre-filled for that market (the drawer's "Alert me").
// /alerts?filters=<screener query> offers "Current filters" as a view. /alerts?tab=inbox opens the inbox.
// #23/#64 (Marc, Nov 20): delivery is said plainly. The open tab checks every 2 minutes (bell + browser notification);
// email is the server cron (/api/alerts/run daily, /api/alerts/run/soon every 10 minutes), paid plans only, never in demo.
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useOnce } from "@/lib/useOnce";
import { runAlertsNow } from "@/components/alerts/AlertRunner";
import { InboxList, markAllRead, useInbox } from "@/components/alerts/Inbox";
import { PushToggle } from "@/components/alerts/PushToggle";
import { Dialog, NumberInput, PageTitle, Segmented, Switch, Tabs, btn, btnGhost, btnPrimary, card, input } from "@/components/kit";
import { KIND_LABEL } from "@/lib/alerts";
import { addPhone, ALERTS_PER_DAY, newTarget, PRESETS, presetOf, presetRow, startChannels, type Preset } from "@/lib/alerts-presets";
import type { CheckSearchResponse } from "@/app/api/check/search/route";
import { fetchMarket } from "@/lib/api";
import type { CheckHit } from "@/lib/check/kalshi-find";
import { KALSHI_ID_PREFIX, kalshiTitle } from "@/lib/kalshiHome";
import { ago, formatCount, price, ret } from "@/lib/format";
import { parse } from "@/lib/filters/url";
import { askPermission } from "@/lib/notify";
import { can as tierCan, useEntitlements } from "@/lib/entitlements";
import { currentMe } from "@/lib/me";
import { track } from "@/lib/telemetry";
import { DEMO_MODE, getRepo, repoReady } from "@/lib/repo";
import { useCollection } from "@/lib/repo/hooks";
import { QuotaExceeded } from "@/lib/repo/supabase";
import type { AlertChannel, AlertRule } from "@/lib/repo/types";
import type { Market } from "@/lib/types";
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

/** True once the account's data has loaded (paid mode), so an empty list isn't shown before the rules arrive. */
function useRepoLoaded(): boolean {
  const [ready, setReady] = useState(DEMO);
  useEffect(() => {
    if (DEMO) return;
    let on = true;
    const done = () => { if (on) setReady(true); };
    void repoReady.then(done);
    const t = setTimeout(done, 8_000);   // a failed load: show what the browser has
    return () => { on = false; clearTimeout(t); };
  }, []);
  return ready;
}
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
    case "closing_soon": return `When ${r.market_id ? "this bet" : "any bet in My list"} closes in ${r.threshold ?? 6} hours or less`;
    case "big_trade": return `When someone bets $10,000 or more on ${r.market_id ? "this bet" : "a bet you saved or have an alert on"} · checked about every 30 minutes`;
    case "weekly_results": return "Your record from the bets you logged, every Monday";
    case "settled": return r.market_id ? "When this bet is decided" : "When a bet you saved or have an alert on is decided";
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

export function AlertsView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const allRules = useCollection("alert_rules");
  const rules = allRules.filter((r) => !presetOf(r));   // your own rules; the five toggles above manage the preset ones
  const loaded = useRepoLoaded();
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
  const [draft, setDraft] = useState<Draft | null>(null);
  const [runMsg, setRunMsg] = useState<string | null>(null);
  const filters = params.get("filters");

  // Drawer's "Alert me": pre-fill a price alert for that market once, then drop the params.
  useEffect(() => {
    const id = params.get("market");
    if (!id) return;
    const side = params.get("side") === "1" ? 1 : params.get("side") === "0" ? 0 : null;
    fetchMarket(id).then(({ market: m }) => {
      const s = m.sides[side ?? m.best.side_index] ?? m.best;
      setDraft({ ...blank(emailNow()), kind: "market_price", name: `${s.outcome} · ${m.question}`.slice(0, 80), market_id: m.id, side_index: s.side_index, threshold: Math.max(0.01, Math.round((s.ask - 0.02) * 100) / 100), view_id: "" });
    }, () => setDraft({ ...blank(emailNow()), kind: "market_price", market_id: id, side_index: side, threshold: null, view_id: "" }));
    const p = new URLSearchParams(params);
    p.delete("market"); p.delete("side");
    router.replace(p.size ? `${pathname}?${p}` : pathname, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const edit = (r: AlertRule) => setDraft({ ...r, view_id: (r.query as { _view?: string } | null)?._view ?? "" });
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
          <Link href="/pricing" onClick={() => track("upgrade_clicked", { feature: "alerts" })} className="font-medium text-accent hover:underline">See plans</Link>
        </p>
      )}
      {(DEMO || can("push") || !known) && (
        <div className={known ? "contents" : "hidden [[data-tier=pro]_&]:contents [[data-tier=premium]_&]:contents"}><PushToggle onTurnedOn={phoneOn} /></div>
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
      <Tabs label="Alerts" value={tab} onChange={setTab} tabs={[{ value: "rules", label: rules.length ? `Alerts you made (${rules.length})` : "Alerts you made" }, { value: "inbox", label: unread ? `Inbox (${formatCount(unread)} new)` : "Inbox" }]} />

      {tab === "rules" ? (
        !rules.length && !loaded ? (
          <div className={`${card} p-6 text-sm text-muted`} role="status" aria-busy="true">Loading your alerts…</div>
        ) : !rules.length ? (
          <div className={`${card} flex flex-col items-start gap-3 p-6`}>
            <h2 className="text-lg font-semibold">No alerts of your own yet</h2>
            <p className="max-w-xl text-sm text-muted">{locked ? "With Pro you can also make your own" : "Flip a switch above, or make your own"}: when a new bet matches one of your saved views, a price hits your target, or a saved bet is about to close.</p>
            {!locked && <button type="button" className={`${btnPrimary} ${freeHide}`} onClick={() => setDraft(blank(emailNow()))}>Create an alert</button>}
          </div>
        ) : (
          <ul className={`${card} divide-y divide-border`}>
            {rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <Switch label={`${r.name} enabled`} checked={r.enabled} onChange={(v) => void getRepo().alert_rules.update(r.id, { enabled: v })} />
                <div className="min-w-0 flex-1 basis-60">
                  <div className={`truncate font-medium ${r.enabled ? "" : "text-muted"}`}>{r.name}</div>
                  <div className="text-sm text-muted">{describe(r)}</div>
                  <div className="text-xs text-muted">{KIND_LABEL[r.kind]} · at most every {r.cooldown_minutes} min · {channelWords(r.channels)}{r.last_fired_at ? ` · last alert ${ago(Date.parse(r.last_fired_at) / 1000)}` : ""}</div>
                </div>
                <div className="ml-auto flex gap-1">
                  <button type="button" className={btnGhost} onClick={() => edit(r)}>Edit</button>
                  <button type="button" className={btnGhost} onClick={() => confirm(`Delete the alert “${r.name}”?`) && void getRepo().alert_rules.remove(r.id)}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : (
        <section aria-label="Inbox" className={`${card} overflow-hidden`}>
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="text-sm text-muted">Last {events.length} alert{events.length === 1 ? "" : "s"}</span>
            <button type="button" onClick={() => void markAllRead()} disabled={!unread} className="text-sm text-accent-hover hover:underline disabled:text-muted disabled:no-underline">Mark all read</button>
          </div>
          <InboxList events={events} />
        </section>
      )}
      <RuleEditor draft={locked ? null : draft} filters={filters} email={email} onClose={() => setDraft(null)} />
    </div>
  );
}

/** Kalshi bets have no estimated return and no big-bet feed, so those two alerts would never fire for one (lib/alerts.ts). */
const takesKalshi = (k: AlertRule["kind"]) => k !== "edge_change" && k !== "big_trade";
const isKalshi = (id: string | null) => !!id?.startsWith(KALSHI_ID_PREFIX);

function MarketPicker({ marketId, side, kalshi, onPick }: { marketId: string | null; side: 0 | 1 | null; kalshi: boolean; onPick: (h: CheckHit) => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<CheckHit[] | "failed" | null>(null);   // null: nothing searched yet
  const [current, setCurrent] = useState<Market | null>(null);
  useEffect(() => {
    if (!marketId) { setCurrent(null); return; }
    if (current?.id === marketId) return;
    fetchMarket(marketId).then((r) => setCurrent(r.market), () => setCurrent(null));
  }, [marketId, current?.id]);
  useEffect(() => {
    if (q.trim().length < 2) { setFound(null); return; }
    let live = true;   // a slow answer to older words never replaces a newer one
    const t = setTimeout(() => fetch(`/api/check/search?${new URLSearchParams({ q: q.trim(), ...(kalshi ? { kalshi: "1" } : {}) })}`)
      .then(async (r) => (r.ok ? ((await r.json()) as CheckSearchResponse).markets : "failed" as const)).catch(() => "failed" as const)
      .then((hits) => { if (live) setFound(hits); }), 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, kalshi]);
  return (
    <div className="flex flex-col gap-2">
      {current && <p className="rounded-input border border-accent-border bg-accent-bg px-3 py-2 text-sm text-accent-soft">{isKalshi(current.id) ? kalshiTitle(current.question, (current.sides[side ?? current.best.side_index] ?? current.best).outcome) : current.question}</p>}
      <input className={input} placeholder={current ? "Search to change the bet" : "Search a team, city or topic"} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search bets" />
      {(found === "failed" || found?.length === 0) && <p className="text-sm text-muted">{found === "failed" ? "Search is unavailable right now. Try again in a moment." : "No open bets match those words. Try fewer or different words."}</p>}
      {found !== "failed" && !!found?.length && (
        <ul className="max-h-48 overflow-y-auto rounded-input border border-border">
          {found.map((h) => (
            <li key={`${h.id}|${h.side_index}`}>
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => { onPick(h); setQ(""); setFound(null); }}>
                <span>{h.question}</span><span className="shrink-0 text-xs text-muted">{h.outcome}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RuleEditor({ draft, filters, email, onClose }: { draft: Draft | null; filters: string | null; email: boolean; onClose: () => void }) {
  const presets = useCollection("presets");
  const { tier } = useEntitlements();
  const bigTradeOk = !DEMO && tier === "premium";   // F16: Premium only; the server withholds the feed from other plans too
  const [d, setD] = useState<Draft>(blank());
  const [sides, setSides] = useState<string[]>(["Yes", "No"]);
  const [auto, setAuto] = useState("");   // the name we filled in from the bet: it follows the bet until the user types their own
  const [failed, setFailed] = useState<string | null>(null);   // said in this window: the page's own "couldn't save" line sits behind it
  useEffect(() => { if (draft) { setD(draft); setAuto(""); setFailed(null); } }, [draft]);
  useEffect(() => {
    if (d.market_id) fetchMarket(d.market_id).then((r) => setSides(r.market.sides.map((s) => s.outcome)), () => {});
  }, [d.market_id]);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const views = [...(filters ? [{ id: "current", name: "Current filters" }] : []), ...allViews(presets)];
  const needsMarket = d.kind === "market_price" || d.kind === "edge_change";
  const valid = (d.kind === "preset_match" ? !!d.view_id : true) && (!needsMarket || (!!d.market_id && d.threshold != null)) && d.cooldown_minutes >= 1;

  const save = useOnce(async () => {
    if (!valid) return;
    let query: AlertRule["query"] = null;
    let name = d.name.trim();
    if (d.kind === "preset_match") {
      const v = d.view_id === "current" ? { id: "current", name: "Current filters", state: parse(filters ?? "") } : viewById(d.view_id, presets);
      if (!v) return;
      query = { ...v.state, _view: v.id, _view_name: v.name };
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
      return setFailed(e instanceof QuotaExceeded ? `${e.message} Delete one first.` : "Couldn't save that. Check your connection and try again.");
    }
    onClose();
  });

  const toggleBrowser = async (on: boolean) => {
    setD((x) => ({ ...x, channels: toggleChannel(x.channels, "push", on) }));
    if (on) await askPermission();   // only on this user action, never on page load
  };

  const kindDefaults: Record<AlertRule["kind"], Partial<Draft>> = {
    preset_match: { threshold: 1 }, market_price: { threshold: null }, edge_change: { threshold: 5 }, closing_soon: { threshold: 6 }, settled: { threshold: null }, big_trade: { threshold: null }, weekly_results: { threshold: null },
  };

  return (
    <Dialog open={draft !== null} onClose={onClose} title={d.id ? "Edit alert" : "New alert"}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted">Alert me when</span>
          <Segmented label="Alert kind" value={d.kind} onChange={(k) => set({ kind: k, ...kindDefaults[k], ...(isKalshi(d.market_id) && !takesKalshi(k) ? { market_id: null, side_index: null, name: d.name === auto ? "" : d.name } : {}) })}
            options={(Object.keys(KIND_LABEL) as AlertRule["kind"][]).filter((k) => k !== "weekly_results" && (k !== "big_trade" || bigTradeOk || d.kind === "big_trade")).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
        </div>

        {d.kind === "preset_match" && (
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
              Which bets (a saved view)
              <select className={input} value={d.view_id} onChange={(e) => set({ view_id: e.target.value })}>
                {views.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </label>
            <label className="flex w-24 flex-col gap-1.5 text-xs font-medium text-muted sm:w-32">
              At most, at once
              <NumberInput ariaLabel="Max alerts per check" value={d.threshold} onChange={(v) => set({ threshold: v === null ? null : Math.min(10, Math.max(1, Math.round(v))) })} min={1} max={10} step="1" />
            </label>
          </div>
        )}

        {d.kind !== "preset_match" && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted">{d.kind === "closing_soon" || d.kind === "settled" || d.kind === "big_trade" ? "Which bet (leave empty for every bet you saved or have alerts on)" : "Which bet"}</span>
            <MarketPicker marketId={d.market_id} side={d.side_index} kalshi={takesKalshi(d.kind)} onPick={(h) => { const n = h.question.slice(0, 80); set({ market_id: h.id, side_index: h.side_index, name: d.name && d.name !== auto ? d.name : n }); setAuto(n); }} />
            {d.market_id && (
              <Segmented label="Side" value={String(d.side_index ?? 0)} onChange={(v) => set({ side_index: v === "1" ? 1 : 0 })}
                options={sides.map((s, i) => ({ value: String(i), label: s }))} />
            )}
          </div>
        )}

        {d.kind === "market_price" && (
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            Tell me when the price is this or lower
            <NumberInput ariaLabel="Target price, as a percent" value={d.threshold === null ? null : +(d.threshold * 100).toFixed(1)} onChange={(v) => set({ threshold: v === null ? null : Math.min(0.99, Math.max(0.01, v / 100)) })} suffix="%" min={1} max={99} />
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
            <NumberInput ariaLabel="Hours before close" value={d.threshold} onChange={(v) => set({ threshold: v === null ? null : Math.max(1, v) })} min={1} step="1" />
          </label>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            Name (optional)
            <input className={input} value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} placeholder="We name it for you" />
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
            Then wait this many minutes before the next one
            <NumberInput ariaLabel="Cooldown in minutes" value={d.cooldown_minutes} onChange={(v) => set({ cooldown_minutes: Math.max(1, Math.round(v ?? 60)) })} min={1} step="1" />
          </label>
        </div>

        <div className="flex flex-col gap-3 rounded-inner border border-border p-3">
          <div className="flex items-center justify-between gap-3 text-sm"><span>In the bell on Kismet</span><span className="text-muted">Always on</span></div>
          <div className="flex items-center justify-between gap-3 text-sm"><span>Notification<span className="block text-xs text-muted">While Kismet is open, and on every device with alerts turned on</span></span><Switch label="Notification" checked={d.channels.includes("push")} onChange={toggleBrowser} /></div>
          {email && <div className="flex items-center justify-between gap-3 text-sm"><span>Email<span className="block text-xs text-muted">Even when Kismet is closed</span></span><Switch label="Email" checked={d.channels.includes("email")} onChange={(v) => setD((x) => ({ ...x, channels: toggleChannel(x.channels, "email", v) }))} /></div>}
          <div className="flex items-center justify-between gap-3 text-sm"><span>Alert is on</span><Switch label="Alert is on" checked={d.enabled} onChange={(v) => set({ enabled: v })} /></div>
        </div>

        {failed && <p role="alert" className="text-sm text-warning">{failed}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btn} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={!valid}>{d.id ? "Save" : "Create alert"}</button>
        </div>
      </form>
    </Dialog>
  );
}
