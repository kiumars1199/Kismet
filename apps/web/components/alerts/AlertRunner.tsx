"use client";
// Demo alert evaluator (docs/10 demo deltas): runs enabled rules in the open tab once on load and every
// 2 minutes, writes alert_events (inbox) and shows a browser notification when allowed. Mounted in app/layout.tsx.
import { phoneWords } from "@/lib/shortBet";
import { useEffect } from "react";
import { eventHref } from "@/components/alerts/eventHref";
import { recall, runRules } from "@/lib/alerts";
import { ALERTS_PER_DAY } from "@/lib/alerts-presets";
import { fetchFlags, fetchMarkets, fetchRow } from "@/lib/api";
import { fetchEnds } from "@/lib/fetchEnds";
import type { Settlement } from "@/lib/journal";
import { hasPhoneAlerts, showNotification } from "@/lib/notify";
import { getRepo, storeReady } from "@/lib/repo";
import type { Execution } from "@/lib/types";

const EVERY_MS = 120_000;
const memory = new Map<string, Set<string> | boolean>();
let running: Promise<number> | null = null;   // so every request in a run must end (fetchEnds): one lost answer stopped the alerts for as long as the tab stayed open (Dec 25)

/** Evaluate all enabled rules now. Returns how many new alerts fired. Shared by the timer and "Run now". */
export function runAlertsNow(): Promise<number> {
  running ??= (async () => {
    try {
      await storeReady();   // the page opens before the account has loaded: read then, there were no alerts yet, and the next look was 2 minutes away (Dec 26)
      const repo = getRepo();
      const rules = (await repo.alert_rules.list()).filter((r) => r.enabled);
      if (!rules.length) return 0;
      const { timezone, odds_format, favorite_topics } = await repo.profile.get();
      const dayStart = new Date(new Date().toISOString().slice(0, 10)).getTime();
      const told = await repo.alert_events.list(), wait = recall(rules, told, memory, new Date());
      const used = told.filter((e) => Date.parse(e.fired_at) >= dayStart).length;
      const events = await runRules(rules, {
        repo, dailyCap: { max: ALERTS_PER_DAY, used }, timeZone: timezone, favoriteTopics: favorite_topics, odds: odds_format, memory, told: new Set(told.map((e) => `${e.rule_id}|${e.market_id}`)), resting: (r) => wait.has(r.id),
        // /api/flags: Today's list, and the only one with Kalshi's bets among its rows. An alert made from All bets with "Kalshi" picked asked
        // /api/markets, which sends those beside the rows, so an open tab never found one (Dec 27). The daily run reads this same list.
        fetchMarkets: (q) => (q.view === "flags" || q.venue === "kalshi" ? fetchFlags(q) : fetchMarkets(q)),
        fetchMarket: (id) => fetchRow(id).catch(() => null), together: true,
        fetchSettlements: async (ids) => {   // only called by "settled" rules
          const res = await fetchEnds("/api/settle", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
          return res.ok ? ((await res.json()) as Record<string, Settlement>) : {};
        },
        fetchBook: async (token, q, cat) => {
          const res = await fetchEnds(`/api/book?${new URLSearchParams({ token, q: String(q), cat })}`);
          const x = res.ok ? ((await res.json()) as Execution) : null;
          return x?.book_ok ? (x as Execution & { book_ok: true }) : null;
        },
      });
      const sentByServer = events.length > 0 && await hasPhoneAlerts();
      for (const e of events) {
        if (sentByServer || !e.sent_channels.includes("push")) continue;
        const p = e.payload as { title: string; message: string };
        const words = phoneWords(p.title, p.message);
        showNotification(words.title, words.body, () => {
          location.assign(eventHref(e, location.pathname, location.search));
        });
      }
      return events.length;
    } catch {
      return 0; // offline or API down: next tick retries
    } finally {
      running = null;
    }
  })();
  return running;
}

export function AlertRunner() {
  useEffect(() => {
    void runAlertsNow();
    const t = setInterval(() => void runAlertsNow(), EVERY_MS);
    return () => clearInterval(t);
  }, []);
  return null;
}
