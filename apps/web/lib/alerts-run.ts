// The work behind /api/alerts/run (daily, and big trades after a scan) and /api/alerts/run/soon (every 10 minutes).
import "server-only";
import { deliverSaved, runServerAlerts, SOON_KINDS } from "@/lib/alerts-server";
import { fetchBigTrades, tradeStats } from "@/lib/bigtrade";
import { adminEnabled, supabaseAdmin } from "@/lib/auth/server";
import { liveExecution } from "@/lib/book";
import { DEMO_MODE } from "@/lib/config";
import { kalshiListBody, marketsPage } from "@/lib/data/respond";
import { kalshiHomeDefault } from "@/lib/kalshiHome";
import { getStore } from "@/lib/data/store";
import { isKalshiId, kalshiDetail } from "@/lib/data/kalshi-detail";
import type { Tier } from "@/lib/entitlements";
import type { AlertEvent } from "@/lib/repo/types";
import { settleOne } from "@/lib/settle";
import { getSettings } from "@/lib/settings";

/** Last run's counts for the admin health page (app_settings "alerts_last_run"; not a setting, never audited).
 *  The post-scan big-trade runs and the 10-minute ones record under their own keys so they don't hide the daily run's counts. */
async function record(result: object, key: string) {
  const { error } = await supabaseAdmin().from("app_settings")
    .upsert({ key, value: { at: new Date().toISOString(), ...result }, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) console.error("[alerts/run] couldn't record the run:", error.message);
}

export type AlertsRun = "all" | "bigtrade" | "soon";
const KEY: Record<AlertsRun, string> = { all: "alerts_last_run", bigtrade: "alerts_last_bigtrade_run", soon: "alerts_last_soon_run" };

const marketOf = async (s: Awaited<ReturnType<typeof getStore>>, id: string) =>
  isKalshiId(id) ? kalshiDetail(s, id).catch(() => null) : s.flagsById.get(id) ?? s.byId.get(id) ?? null;

/** An alert an open tab just saved: send it on (lib/alerts-server.ts deliverSaved). Never throws; the alert is in the bell either way. */
export async function sendSavedAlert(userId: string, tier: Tier, ev: AlertEvent): Promise<void> {
  try {
    if (!adminEnabled() || !(await getSettings()).alerts_enabled) return;
    await deliverSaved(supabaseAdmin(), { fetchMarket: async (id) => marketOf(await getStore(), id) }, userId, tier, ev);
  } catch (e) {
    console.error("[alerts/saved] delivery failed:", (e as Error).message);
  }
}

/** One run, for a caller already checked against the cron secret. */
export async function alertsRun(which: AlertsRun): Promise<Response> {
  const key = KEY[which];
  if (DEMO_MODE) return Response.json({ ran: false, reason: "demo mode evaluates alerts in the browser" });
  if (!adminEnabled()) return Response.json({ ran: false, reason: "Supabase service role not configured" });
  if (!(await getSettings()).alerts_enabled) {   // admin kill switch (T-142)
    const out = { ran: false, reason: "alert sending is paused in admin settings" };
    await record(out, key);
    return Response.json(out);
  }
  try {
    let loading: ReturnType<typeof getStore> | undefined;
    const store = () => (loading ??= getStore());   // live data: only Pro and Premium rules fire. Loaded only if a rule asks: most 10-minute runs have none
    const trades = tradeStats();
    const counts = await runServerAlerts(supabaseAdmin(), {
      // Today's list is Kalshi's (its default venue); without Kalshi data, or with that default switched off, the Polymarket one
      fetchMarkets: async (q) => (q.venue === "kalshi" && kalshiHomeDefault() ? await kalshiListBody(await store(), q, "pro", "alerts").catch(() => undefined) : undefined)
        ?? marketsPage(await store(), { ...q, venue: "all" }),
      fetchMarket: async (id) => marketOf(await store(), id),
      fetchBook: liveExecution,
      fetchBigTrades: (ids, since) => fetchBigTrades(ids, since, trades),   // F16 (Premium only: the evaluator withholds it from Free and Pro)
      fetchSettlement: settleOne,   // F10 "settled" rules: Polymarket's market status (cached 10 min, resolved forever)
    }, new Date(), which === "all" ? {} : which === "soon" ? { kinds: SOON_KINDS } : { kinds: ["big_trade"] });
    // F16: one line per run, so the first live run shows what the trade feed sent (and which way it is ordered)
    if (trades.requests) console.log(`[alerts/run] big-trade feed: ${trades.requests} requests, ${trades.trades} trades, newest ${trades.newest ? new Date(trades.newest * 1000).toISOString() : "none"}`);
    await record({ ran: true, ...counts }, key);
    return Response.json({ ran: true, ...counts });
  } catch (e) {
    console.error("[alerts/run]", (e as Error).message);
    await record({ ran: false, error: "alert run failed" }, key);
    return Response.json({ ran: false, error: "alert run failed" }, { status: 500 });
  }
}
