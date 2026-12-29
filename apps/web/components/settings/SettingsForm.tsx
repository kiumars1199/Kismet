"use client";
// /settings (T-34, docs/05 F-17, F-13, F-21): display, sizing, topics, notifications, data.
import { LinkPending } from "@/components/shell/LinkPending";
import { DownloadData } from "@/components/account/DownloadData";
import { useMe } from "@/lib/me";
import { saveFile } from "@/lib/saveFile";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { NumberInput, Segmented, Switch, btn, btnDanger, card, input } from "@/components/kit";
import { TopicsPicker } from "@/components/settings/TopicsPicker";
import { TAXONOMY } from "@/lib/taxonomy";
import { timeZoneOptions } from "@/lib/timezones";
import { markZoneChosen } from "@/lib/repo/homeZone";
import { askPermission, browserAlertsOn, notifyState, setBrowserAlerts, type NotifyState } from "@/lib/notify";
import { useNotifyChanged } from "@/lib/notifyChanged";
import { PAYOUT_PREFS, type PayoutPref } from "@/lib/payout-pref";
import Link from "next/link";
import { getRepo } from "@/lib/repo";
import { accountsOn, savedWhere } from "@/lib/saved-where";
import { useProfile } from "@/lib/repo/hooks";
import type { CollectionName, Profile } from "@/lib/repo/types";

const patch = (p: Partial<Profile>) => void getRepo().profile.patch(p);
const COLLECTIONS: CollectionName[] = ["presets", "dashboards", "watchlist", "alert_rules", "alert_events", "journal"];
/** The same words as the tabs on Today. */
const OPENS_ON: Record<PayoutPref, string> = { safer: "1.1–1.5x", mid: "1.5–3x", big: "3x+" };
const KELLY = [0.1, 0.25, 0.5, 1] as const;
const kellyName = (f: number) => (f === 1 ? "Full" : f === 0.5 ? "Half" : f === 0.25 ? "Quarter" : `${Math.round(f * 100)}%`);

const JUMPS = [["s-display", "Display"], ["s-topics", "Topics"], ["s-notify", "Notifications"], ["s-sizing", "Bet size"], ["s-data", "Your data"]] as const;

function Section({ id, title, sub, children }: { id: string; title: string; sub?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`${card} p-5 md:p-6`}>
      <h2 id={id} className="scroll-mt-24 text-lg font-semibold">{title}</h2>
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      <div className="mt-4 flex flex-col divide-y divide-border">{children}</div>
    </section>
  );
}

function Row({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between md:gap-8">
      <div className="max-w-md">
        <div className="font-medium">{title}</div>
        {sub && <div className="mt-0.5 text-sm text-muted">{sub}</div>}
      </div>
      <div className="md:flex-none">{children}</div>
    </div>
  );
}

export function SettingsForm() {
  const profile = useProfile();
  const zones = useMemo(() => timeZoneOptions(profile.timezone), [profile.timezone]);   // the saved zone and "UTC" are always options

  return (
    <div className="flex flex-col gap-5">
      {/* a phone's Settings is six screens long, most of it topics: straight to a part of it (Dec 24) */}
      <nav aria-label="Settings sections" data-testid="settings-jump" className="flex flex-wrap gap-2 md:hidden">
        {JUMPS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-[14px] font-medium text-soft hover:border-accent-border">{label}</a>
        ))}
      </nav>
      <Section id="s-display" title="Display">
        {/* Dec 23: setup asks for this and says "You can change it anytime", and nowhere could */}
        <Row title="Today opens on" sub="The payouts you see first. Bigger payouts win less often.">
          <Segmented label="Today opens on" value={profile.payout_pref ?? "safer"} onChange={(v) => patch({ payout_pref: v })}
            options={PAYOUT_PREFS.map((o) => ({ value: o.id, label: OPENS_ON[o.id] }))} />
        </Row>
        <Row title="How much you usually bet" sub="Filled in for you when you save a bet you placed.">
          <div className="md:w-48">
            <NumberInput required ariaLabel="How much you usually bet, in dollars" prefix="$" min={1} value={profile.default_stake_usd}
              onChange={(v) => v !== null && v > 0 && patch({ default_stake_usd: Math.min(1e6, v) }) /* the most a bet in My bets can be */} />
          </div>
        </Row>
        {/* Dec 27: it was "Odds format: how a price is written", with Percent, Multiplier and American, and changed nothing on any page. Only alerts read it */}
        <Row title="Payout in alerts" sub="How an alert writes what a bet pays. The pages always show it as 1.47x.">
          <Segmented label="Payout in alerts" value={profile.odds_format === "american" ? "american" : "decimal"} onChange={(v) => patch({ odds_format: v })}
            options={[{ value: "decimal", label: "1.47x" }, { value: "american", label: "American · −213" }]} />
        </Row>
        <Row title="Show numbers as" sub="Simple shows the chance to win and the payout. On Polymarket bets and the calculators, Pro also shows the gap between the chance and the price.">
          <Segmented label="Show numbers as" value={profile.numbers_mode} onChange={(v) => patch({ numbers_mode: v })}
            options={[{ value: "simple", label: "Simple" }, { value: "pro", label: "Pro (gap in points)" }]} />
        </Row>
        <Row title="Theme">
          <Segmented label="Theme" value={profile.theme} onChange={(v) => patch({ theme: v })}
            options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }]} />
        </Row>
        <Row title="Spacing" sub="Compact fits more bets on the screen.">
          <Segmented label="Spacing" value={profile.density} onChange={(v) => patch({ density: v })}
            options={[{ value: "comfortable", label: "Comfortable" }, { value: "compact", label: "Compact" }]} />
        </Row>
        <Row title="Time zone" sub="Used for alerts, the morning email and the dates in My bets.">
          <select aria-label="Time zone" value={profile.timezone} onChange={(e) => { markZoneChosen(); patch({ timezone: e.target.value }); }} className={`${input} md:w-72 md:text-sm`}>
            {zones.map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}
          </select>
        </Row>
      </Section>

      <Section id="s-sizing" title="Bet size calculator" sub="Optional. Filled in for you under Calculators, Bet size, and in a Polymarket bet's full details. It is math on your own numbers, not advice.">
        <Row title="Betting money" sub={savedWhere().bankroll}>
          <div className="md:w-48">
            <NumberInput ariaLabel="Betting money in dollars" prefix="$" min={0} value={profile.bankroll_usd}
              onChange={(v) => patch({ bankroll_usd: v !== null && v >= 0 ? Math.min(1e9, v) : null })} placeholder="e.g. 1000" />
          </div>
        </Row>
        <Row title="How much of the size to use" sub="The Kelly formula turns a chance and a price into a bet size. This is how much of that size to use: smaller is more careful.">
          <Segmented label="How much of the size to use" value={String(profile.kelly_fraction)}
            onChange={(v) => patch({ kelly_fraction: Number(v) })}
            options={KELLY.map((f) => ({ value: String(f), label: kellyName(f) }))} />
        </Row>
      </Section>

      <Section id="s-topics" title="Topics" sub="Today opens on these. Chosen by you, never from your bets.">
        <div className="pt-0"><TopicsPicker inSettings /></div>
        {profile.favorite_topics.length > 0 && (
          <p className="pt-3 text-sm text-muted">Favorites: {profile.favorite_topics.map((id) => TAXONOMY[id]?.label ?? id).join(", ")}</p>
        )}
      </Section>

      <Notifications />
      <DataSection />
    </div>
  );
}

const STATE_TEXT: Record<Exclude<NotifyState, "unsupported">, string> = {
  default: "The browser will ask for permission when you turn this on.",
  granted: "Permission granted.",
  denied: "Blocked in your browser settings. Allow notifications for this site to use them.",
};

function Notifications() {
  const [state, setState] = useState<NotifyState>("unsupported");
  const [on, setOn] = useState(true);
  useEffect(() => { setState(notifyState()); setOn(browserAlertsOn()); }, []);
  useNotifyChanged(() => setState(notifyState()));   // allowed in the browser's settings meanwhile: it still said "Blocked" (Dec 29)
  const toggle = async (v: boolean) => {
    setBrowserAlerts(v);
    setOn(v);
    if (v) setState(await askPermission());
  };
  return (
    <Section id="s-notify" title="Notifications" sub="Alerts always show under the bell.">
      <Row title="Alerts on this phone or computer" sub="Choose what you're told about, and get it even when Kismet is closed.">
        <Link href="/alerts" className={btn}>Go to Alerts<LinkPending late /></Link>
      </Row>
      {/* an iPhone has none of these, and "doesn't support notifications" read as if no alert could reach it */}
      {state !== "unsupported" && (
        <Row title="Pop-ups while Kismet is open" sub={STATE_TEXT[state]}>
          <Switch label="Pop-ups while Kismet is open" checked={on && state === "granted"} onChange={toggle} />
        </Row>
      )}
    </Section>
  );
}

function DataSection() {
  const [cleared, setCleared] = useState(false);
  const signedIn = !!useMe()?.user;
  const exportAll = async () => {
    const repo = getRepo();
    const out: Record<string, unknown> = { exported_at: new Date().toISOString(), profile: await repo.profile.get() };
    for (const c of COLLECTIONS) out[c] = await repo[c].list();
    saveFile(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }), `kismet-data-${new Date().toISOString().slice(0, 10)}.json`);
  };
  const clear = () => {
    if (!confirm("Delete everything Kismet saved on this device: settings, saved views, My list, My bets, alerts and dashboards? This can't be undone.")) return;
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith("me:v1:")) localStorage.removeItem(k);
    } catch { /* storage blocked */ }
    setCleared(true);
    location.reload();
  };
  return (
    <Section id="s-data" title="Your data" sub={savedWhere().data}>
      <Row title="Export" sub="Download all your settings, saves, bets and alerts as one file.">
        {/* an account's file comes from the server, as on Account: this page holds only the latest alerts, and nothing at all until it has loaded (Dec 29) */}
        {signedIn ? <DownloadData /> : <button type="button" className={btn} onClick={exportAll}>Export my data</button>}
      </Row>
      {/* #22: signed in, the data is in the account; clearing this browser would delete nothing, so point to /account */}
      {accountsOn() ? (
        <Row title="Delete your data" sub="Deleting your account removes your settings, saved views, My list, My bets and alerts.">
          <Link href="/account" className={btn}>Go to Account<LinkPending late /></Link>
        </Row>
      ) : (
        <Row title="Clear local data" sub="Removes everything above from this browser.">
          <button type="button" className={btnDanger} onClick={clear} disabled={cleared}>Clear local data</button>
        </Row>
      )}
    </Section>
  );
}

