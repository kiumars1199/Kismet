// Server alerts evaluator for the /api/alerts/run cron (docs/05 F-11, docs/10 T-45). Server only: uses the
// service-role client. Same rule logic as the demo tab (lib/alerts.ts runRules); this adds per-user tier,
// timezone and quiet hours, and delivery. Insert happens before any send and dedupe_key is unique, so a
// second run in the same cooldown bucket inserts nothing and sends nothing.
import { readByIds, readPages } from "@/lib/pages";
import { isPushEndpoint } from "@/lib/alerts-push-store";
import type { SupabaseClient } from "@supabase/supabase-js";
import { liveRoi, restsADay, runRules, type Deps } from "@/lib/alerts";
import { ALERTS_PER_DAY } from "@/lib/alerts-presets";
import { pushConfigured, sendPush, type PushSub } from "@/lib/alerts-push";
import { sendEmail, siteUrl, unsubscribeUrl } from "@/lib/email";
import { isAdminEmail } from "@/lib/admin/core";
import { DEMO_MODE } from "@/lib/config";
import { alertEmail, DISCLAIMER, weeklyResultsEmail } from "@/lib/email/templates";
import { isPaused } from "@/lib/account/pause";
import { can, effectiveTier, type Tier } from "@/lib/entitlements";
import { opensMyBets } from "@/lib/alertPath";
import { UniqueViolation, type AlertEvent, type AlertKind, type AlertRule, type JournalEntry, type OddsFormat, type Repo, type WatchlistItem } from "@/lib/repo/types";

type Row = AlertRule & { user_id: string };
export type Source = Pick<Deps, "fetchMarkets" | "fetchMarket" | "fetchBook" | "fetchSettlement" | "fetchBigTrades">;
export interface RunCounts { users: number; rules: number; events: number; emails: number; webhooks: number; pushes: number; errors: number }

// docs/15: webhooks only to these prefixes (same as the alert_rules schema), checked again after URL normalization
const HOOKS = { discord: "https://discord.com/api/webhooks/", telegram: "https://api.telegram.org/" } as const;
export function webhookUrl(ch: keyof typeof HOOKS, raw: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.href.startsWith(HOOKS[ch]) && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

// ponytail: Telegram's chat_id must be in the saved URL's query (…/sendMessage?chat_id=…); add a chat_id field if users trip on it.
async function postHook(ch: keyof typeof HOOKS, url: string, text: string): Promise<boolean> {
  const res = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ch === "discord" ? { content: text.slice(0, 2000) } : { text: text.slice(0, 4096) }),
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8_000),
  });
  return res.ok;
}

const must = <T>(r: { data: T | null; error: { message: string } | null }, what: string): T => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as T;
};

/** One trade-feed request per distinct event set per run, shared by every Premium user in it. */
const memoTrades = (f: NonNullable<Source["fetchBigTrades"]>): NonNullable<Source["fetchBigTrades"]> => {
  const seen = new Map<string, ReturnType<typeof f>>();
  return (ids, since) => {
    const k = `${since}|${[...new Set(ids)].sort().join(",")}`;
    if (!seen.has(k)) seen.set(k, f(ids, since));
    return seen.get(k)!;
  };
};

/** Alerts that are useless a day late. /api/alerts/run/soon checks only these, every 10 minutes (vercel.json); new bets and the weekly summary
 *  stay with the daily run, so they can't use up the day's alerts. */
export const SOON_KINDS: AlertKind[] = ["closing_soon", "market_price", "edge_change", "settled"];

/** ?kind= on /api/alerts/run. None: every kind (the daily cron). "bigtrade": only big-trade rules (refresh.yml, after
 *  every scan, so a big trade is alerted within one scan). Anything else: null, and the route answers 400. */
export function kindsFromQuery(url: string): AlertKind[] | undefined | null {
  const k = new URL(url).searchParams.get("kind");
  if (k === null) return undefined;
  return k === "bigtrade" ? ["big_trade"] : null;
}

/** Admins have Premium with no subscriptions row saying so. A failed lookup reads as not an admin. */
async function isAdmin(db: SupabaseClient, uid: string): Promise<boolean> {
  if (!process.env.ADMIN_EMAILS) return false;
  try {
    const { user } = (await db.auth.admin.getUserById(uid)).data;
    return isAdminEmail(user && { email: user.email, verified: !!user.email_confirmed_at }, process.env.ADMIN_EMAILS, DEMO_MODE);
  } catch { return false; }
}

/** One person's way out: their address, read the first time an email needs it, and their phones and browsers. */
interface To { uid: string; tier: Tier; timeZone: string; email?: string | null; devices: (PushSub & { id: string })[] }

async function devicesOf(db: SupabaseClient, uid: string, counts: RunCounts): Promise<To["devices"]> {
  const r = await db.from("push_subscriptions").select("id, endpoint, keys").eq("user_id", uid);
  if (r.error) counts.errors++;
  // the table takes rows from the user directly (RLS), so the push-service check runs again here, before anything is sent (audit, Dec 12)
  return ((r.data ?? []) as To["devices"]).filter((d) => isPushEndpoint(d.endpoint));
}

/** Send one saved alert to every place its rule names, then record what really went out. */
async function deliver(db: SupabaseClient, src: Pick<Source, "fetchMarket">, to: To, rule: AlertRule, ev: AlertEvent, live: Map<string, { ask: number; roi: number }>, counts: RunCounts): Promise<void> {
  const { uid, tier, timeZone } = to;
  const m = await src.fetchMarket(ev.market_id);
  const s = m && (m.sides[ev.side_index ?? m.best.side_index] ?? m.best);
  // Dec 26: a decided Kalshi bet has nearly always left the list, and without the bet no email and no webhook went out, only the phone's
  const words = ev.payload as { title?: string; message?: string } | null, over = rule.kind === "settled" && !m;
  const path = opensMyBets(ev.market_id) ? "/bets" : `/m/${encodeURIComponent(ev.market_id)}${ev.side_index === null ? "" : `?side=${ev.side_index}`}`;
  const sent = ["in_app"];
  try {
    if (rule.kind === "weekly_results" && rule.channels.includes("email")) {
      if (to.email === undefined) to.email = (await db.auth.admin.getUserById(uid)).data.user?.email ?? null;
      if (to.email) {
        const p = ev.payload as { message?: string } | null;
        const r = await sendEmail(weeklyResultsEmail({ to: to.email, message: p?.message ?? "", unsubscribeUrl: unsubscribeUrl(uid, rule.id) }));
        if (r.sent) { sent.push("email"); counts.emails++; }
      }
    } else if (((m && s) || over) && rule.channels.includes("email")) {
      if (to.email === undefined) to.email = (await db.auth.admin.getUserById(uid)).data.user?.email ?? null;
      if (to.email) {
        const unsub = unsubscribeUrl(uid, rule.id);
        const r = await sendEmail(alertEmail({ to: to.email, ruleName: rule.name, market: m, side: s, timeZone, ...(over ? { heading: words?.title, path } : {}),
          live: m && s ? live.get(m.tokens[s.side_index] ?? "") : null, unsubscribeUrl: unsub,
          text: (ev.payload as { message?: string } | null)?.message }));
        if (r.sent) { sent.push("email"); counts.emails++; }
      }
    }
    if ((m || over) && can(tier, "webhooks")) {
      const p = ev.payload as { title?: string; message?: string } | null;
      const text = [p?.title, p?.message, `${siteUrl()}${m ? `/m/${encodeURIComponent(m.id)}` : path}`, DISCLAIMER].filter(Boolean).join("\n");
      for (const ch of ["discord", "telegram"] as const) {
        const url = rule.channels.includes(ch) ? webhookUrl(ch, rule.webhook_url) : null;
        if (url && (await postHook(ch, url, text))) { sent.push(ch); counts.webhooks++; }
      }
    }
    if (to.devices.length && rule.channels.includes("push")) {
      const p = ev.payload as { title?: string; message?: string } | null;
      const body = { title: p?.title ?? rule.name, body: p?.message ?? "", url: rule.kind === "weekly_results" ? "/bets" : rule.kind === "settled" ? path : `/m/${encodeURIComponent(ev.market_id)}` };
      let ok = false;
      for (const dev of [...to.devices]) {
        const res = await sendPush({ endpoint: dev.endpoint, keys: dev.keys }, body);
        if (res === "sent") ok = true;
        else if (res === "gone") {   // the push service forgot this device: drop it
          await db.from("push_subscriptions").delete().eq("id", dev.id).eq("user_id", uid);
          to.devices = to.devices.filter((x) => x.id !== dev.id);
        } else counts.errors++;
      }
      if (ok) { sent.push("push"); counts.pushes++; }
    }
  } catch (e) {
    console.error("[alerts/run] delivery failed:", (e as Error).message);   // event stays; never re-sent
    counts.errors++;
  }
  // record what actually went out: "push" only when a push service accepted it
  const u = await db.from("alert_events").update({ sent_channels: sent }).eq("id", ev.id);
  if (u.error) counts.errors++;
}

/** An open Kismet tab checks every 2 minutes, so it often saves an alert before the server's own run, which then skips it as already said:
 *  the phone, the email and the webhooks got nothing (Dec 23). So the server sends those when the tab saves the alert. The rule, its
 *  channels and the day's cap are read here, never taken from the browser. */
export async function deliverSaved(db: SupabaseClient, src: Pick<Source, "fetchMarket">, uid: string, tier: Tier, ev: AlertEvent, now = new Date()): Promise<RunCounts> {
  const counts: RunCounts = { users: 1, rules: 1, events: 1, emails: 0, webhooks: 0, pushes: 0, errors: 0 };
  if (!can(tier, "alerts") || !ev.rule_id) return counts;
  const rule = (must<Row[]>(await db.from("alert_rules").select("*").eq("id", ev.rule_id).eq("user_id", uid), "alert_rules read") ?? [])[0];
  if (!rule?.enabled || !rule.channels.length) return counts;
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const today = await db.from("alert_events").select("id", { count: "exact", head: true }).eq("user_id", uid).gte("fired_at", dayStart);
  // this alert is already one of them; the weekly summary may be one past the cap (lib/alerts.ts)
  if (today.error || typeof today.count !== "number" || today.count > ALERTS_PER_DAY + (rule.kind === "weekly_results" ? 1 : 0)) return counts;
  const prof = (must<{ timezone: string | null; paused_until?: string | null }[]>(await db.from("profiles").select("*").eq("user_id", uid), "profiles read") ?? [])[0];
  if (isPaused(prof?.paused_until, now.getTime())) return counts;   // a tab left open on another device during a break
  const devices = pushConfigured() && can(tier, "push") && rule.channels.includes("push") ? await devicesOf(db, uid, counts) : [];
  await deliver(db, src, { uid, tier, timeZone: prof?.timezone || "America/New_York", devices }, rule, ev, new Map(), counts);
  return counts;
}

/** The run may take 60 s (app/api/alerts/run); it takes nobody new on in time to finish those it has. */
const RUN_MS = 45_000;
const PEOPLE_AT_ONCE = 5;

export async function runServerAlerts(db: SupabaseClient, src: Source, now = new Date(), opts: { kinds?: AlertKind[]; clock?: () => number } = {}): Promise<RunCounts> {
  const clock = opts.clock ?? Date.now, t0 = clock();
  // page by page: the database returns at most 1,000 rows a read, and paid plans have no alert limit, so one person's rules could push out everyone else's
  const all = await readPages<Row>((a, b) => db.from("alert_rules").select("*").eq("enabled", true).order("id").range(a, b), "alert_rules", Infinity);
  const counts: RunCounts = { users: 0, rules: 0, events: 0, emails: 0, webhooks: 0, pushes: 0, errors: 0 };
  const runs = (r: Row) => !opts.kinds || opts.kinds.includes(r.kind);
  // users with nothing to evaluate in this run are skipped; their other rules stay in as context
  const rules = all.filter((r) => all.some((x) => x.user_id === r.user_id && runs(x)));
  if (!rules.length) return counts;
  const bigTrades = src.fetchBigTrades ? memoTrades(src.fetchBigTrades) : undefined;
  const users = [...new Set(rules.map((r) => r.user_id))];
  const profiles = await readByIds(users, async (some) => must<{ user_id: string; timezone: string | null; odds_format: OddsFormat | null; favorite_topics?: string[] | null; paused_until?: string | null }[]>(
    await db.from("profiles").select("*").in("user_id", some), "profiles read") ?? []);
  // "*": tier plus the admin comp columns (T-140) when the migration has run
  const subs = await readByIds(users, async (some) => must<{ user_id: string; tier: string; comp_tier?: string | null; comp_expires_at?: string | null }[]>(
    await db.from("subscriptions").select("*").in("user_id", some), "subscriptions read") ?? []);
  // preset_match "new market" memory survives serverless runs as the rule's past events.
  // ponytail: last 5000 events per 100 preset rules; a seen-keys column if rules match more than that.
  const presetIds = rules.filter((r) => r.kind === "preset_match" || r.kind === "settled").map((r) => r.id);
  const moveIds = rules.filter((r) => r.kind === "edge_change" && !r.market_id).map((r) => r.id);
  const moves = await readByIds(moveIds, (some) => readPages<{ rule_id: string; market_id: string; payload: { above?: boolean } | null }>((a, b) =>
    db.from("alert_events").select("rule_id, market_id, payload, fired_at").in("rule_id", some)
      .order("fired_at", { ascending: false }).order("id", { ascending: false }).range(a, b), "alert_events", 2));
  const seen = await readByIds(presetIds, (some) => readPages<{ rule_id: string; market_id: string; side_index: number | null }>((a, b) =>
    db.from("alert_events").select("rule_id, market_id, side_index").in("rule_id", some)
      .order("fired_at", { ascending: false }).order("id", { ascending: false }).range(a, b), "alert_events", 5));

  const one = async (uid: string): Promise<void> => {
    // F8 "Take a break": no bet alerts until it ends, on the phone, by email or in the bell (Dec 25: only the morning email stopped)
    if (isPaused(profiles.find((p) => p.user_id === uid)?.paused_until, now.getTime())) return;
    let tier: Tier = effectiveTier(subs.find((s) => s.user_id === uid), now.getTime());
    if (tier === "free" && await isAdmin(db, uid)) tier = "premium";   // as on the site (lib/auth/server.ts meOf): Marc's alerts were skipped as a lapsed plan (Dec 23)
    if (!can(tier, "alerts")) return;   // lapsed plan: rules stay stored but never fire
    const mine = rules.filter((r) => r.user_id === uid);
    const prof = profiles.find((p) => p.user_id === uid);
    const timeZone = prof?.timezone || "America/New_York";
    const memory: Deps["memory"] = new Map();
    for (const r of mine.filter((x) => x.kind === "preset_match"))
      memory.set(r.id, new Set(seen.filter((e) => e.rule_id === r.id).map((e) => `${e.market_id}|${e.side_index}`)));
    for (const e of moves) {   // newest first: the first event per rule and market is its last known state
      const k = `${e.rule_id}|${e.market_id}`;
      if (mine.some((r) => r.id === e.rule_id) && !memory.has(k) && typeof e.payload?.above === "boolean") memory.set(k, e.payload.above);
    }
    // ponytail: edge_change has no stored above/below state, so while above it fires once per cooldown bucket.
    const live = new Map<string, { ask: number; roi: number }>();
    const repo = {
      alert_events: {
        insert: async (row: Omit<AlertEvent, "id" | "fired_at">) => {
          const r = await db.from("alert_events").insert({ ...row, user_id: uid }).select().single();
          if (r.error?.code === "23505") throw new UniqueViolation("alert_events");
          return must<AlertEvent>(r, "alert_events insert");
        },
      },
      alert_rules: {
        update: async (id: string, patch: Partial<AlertRule>) => {
          must(await db.from("alert_rules").update(patch).eq("id", id).eq("user_id", uid), "alert_rules update");
          return null;
        },
      },
      journal: {
        list: async () => readPages<Pick<JournalEntry, "market_id" | "side_index" | "question" | "outcome" | "result" | "settled_at">>((a, b) =>
          db.from("journal").select("market_id, side_index, question, outcome, result, settled_at").eq("user_id", uid).order("id").range(a, b), "journal"),
      },
      watchlist: {
        list: async () => readPages<Pick<WatchlistItem, "market_id" | "side_index" | "snapshot">>((a, b) =>   // snapshot: when the bet closes
          db.from("watchlist").select("market_id, side_index, snapshot").eq("user_id", uid).order("id").range(a, b), "watchlist"),
      },
    } as unknown as Repo;
    // the hard daily cap: alerts already sent to this user since UTC midnight (the table's own rows), so a rule can't push past it
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
    const todays = await db.from("alert_events").select("id", { count: "exact", head: true }).eq("user_id", uid).gte("fired_at", dayStart);
    const deps: Deps = {
      // the count couldn't be read: treat the day as full (fail closed), so an outage never lifts the cap
      ...src, repo, now, dailyCap: { max: ALERTS_PER_DAY, used: todays.error || typeof todays.count !== "number" ? ALERTS_PER_DAY : todays.count }, timeZone, favoriteTopics: prof?.favorite_topics ?? undefined, odds: prof?.odds_format ?? "percent", memory, kinds: opts.kinds, owner: uid,
      resting: (r) => restsADay(r, now),
      told: new Set(seen.map((e) => `${e.rule_id}|${e.market_id}`)),
      // F16: Premium only. Free and Pro get no feed, so a big_trade rule on those plans can never fire.
      fetchBigTrades: tier === "premium" ? bigTrades : undefined,
      fetchBook: async (token, q, cat) => {
        const x = await src.fetchBook(token, q, cat);
        if (x) live.set(token, { ask: x.best_ask, roi: liveRoi(x) });
        return x;
      },
    };

    counts.users++;
    counts.rules += mine.filter(runs).length;
    let events: AlertEvent[];
    try { events = await runRules(mine, deps); } catch (e) {
      console.error("[alerts/run] user failed:", (e as Error).message);
      counts.errors++;
      return;
    }
    counts.events += events.length;
    // F10: this user's devices, read once and only when a fired rule asks for push on a plan that has it.
    // Only events inserted this run get here (dedupe_key is unique), so each event is pushed at most once.
    const wantsPush = pushConfigured() && can(tier, "push") && events.some((e) => mine.find((r) => r.id === e.rule_id)?.channels.includes("push"));
    const to: To = { uid, tier, timeZone, devices: wantsPush ? await devicesOf(db, uid, counts) : [] };
    for (const ev of events) await deliver(db, src, to, mine.find((r) => r.id === ev.rule_id)!, ev, live, counts);
  };
  // Dec 25: one person after another, always in the same order: a run out of time left the same people without their alerts every time. Now a few at
  // once, each run starts with someone else, and one person's failed read no longer ends the run for everyone after them.
  const slot = Math.floor(now.getTime() / 600_000), at = (slot * 7 + Math.floor(slot / 144) * 11) % users.length;
  const order = [...users.slice(at), ...users.slice(0, at)];
  let next = 0;
  await Promise.all(Array.from({ length: PEOPLE_AT_ONCE }, async () => {
    while (next < order.length && clock() - t0 < RUN_MS) {
      const uid = order[next++]!;
      try { await one(uid); } catch (e) {
        console.error("[alerts/run] user failed:", (e as Error).message);
        counts.errors++;
      }
    }
  }));
  if (next < order.length) console.warn(`[alerts/run] out of time: ${order.length - next} of ${order.length} people left for the next run`);
  return counts;
}
