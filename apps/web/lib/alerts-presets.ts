// UI v2 Alerts (docs/design/ui-v2/Alerts): five plain toggles. Each one is an ordinary alert rule (same table, same RLS, same evaluator
// in lib/alerts.ts) marked with query._preset, so turning one on creates the rule and turning it off disables it. The alerts are
// the same for everyone (a filter on the same ranked list); "my sports" is the user's own topic choice. At most ALERTS_PER_DAY alerts a day
// reach one user, whatever rules fire: lib/alerts.ts runRules enforces it (dailyCap), and the server sender counts today's events.
import type { AlertRule } from "@/lib/repo/types";
import { BY_CHANCE } from "@/lib/ice-home";

export const ALERTS_PER_DAY = 5;

export type PresetId = "top_pick" | "price_moves" | "closing_soon" | "big_payout" | "weekly";
export interface Preset { id: PresetId; title: string; sub: string; rule: Pick<AlertRule, "name" | "kind" | "threshold" | "cooldown_minutes"> & { query: Record<string, unknown> } }

export const PRESETS: readonly Preset[] = [
  // M2b: the alerts read the home's own ranked list (strict_tier: open bets by chance while nothing validates, the picks once something does)
  { id: "top_pick", title: "New likely bet in my sports", sub: "The most likely bets in the sports you chose, as they appear",
    rule: { name: "New likely bet in my sports", kind: "preset_match", threshold: 3, cooldown_minutes: 60, query: { view: "flags", favorites_only: true, strict_tier: true, pays_min: 1.1, sort: BY_CHANCE, _preset: "top_pick", _view_name: "Most likely in my sports" } } },
  { id: "price_moves", title: "Price moves on saved bets", sub: "When the price of a saved bet moves",
    rule: { name: "Price moves on saved bets", kind: "edge_change", threshold: 0, cooldown_minutes: 60, query: { _preset: "price_moves" } } },
  { id: "closing_soon", title: "Closing soon", sub: "1 hour before a saved bet closes or its game starts",
    rule: { name: "Closing soon", kind: "closing_soon", threshold: 1, cooldown_minutes: 60, query: { _preset: "closing_soon" } } },
  { id: "big_payout", title: "Big payout alert", sub: "When a new 3x+ bet is listed",
    rule: { name: "Big payout alert", kind: "preset_match", threshold: 3, cooldown_minutes: 60, query: { view: "flags", pays_min: 3, strict_tier: true, sort: BY_CHANCE, _preset: "big_payout", _view_name: "Bets paying 3x or more" } } },
  { id: "weekly", title: "Weekly results", sub: "Your record every Monday",
    rule: { name: "Weekly results", kind: "weekly_results", threshold: null, cooldown_minutes: 60, query: { _preset: "weekly" } } },
];

export const presetOf = (r: Pick<AlertRule, "query">): PresetId | null => {
  const id = (r.query as { _preset?: string } | null)?._preset;
  return PRESETS.some((p) => p.id === id) ? (id as PresetId) : null;
};

/** Channels a new alert starts with. Dec 23: "push" was missing, so the switches only ever emailed, even with phone alerts on. It reaches
 *  only a phone or browser the user turned on themselves, so without one it sends nothing. `paid`: the plan gets email and phone alerts. */
export const startChannels = (paid: boolean): AlertRule["channels"] => (paid ? ["email", "push"] : []);

/** The row to insert when a toggle is turned on for the first time. */
export const presetRow = (p: Preset, paid: boolean): Omit<AlertRule, "id" | "created_at"> => ({
  ...p.rule, enabled: true, market_id: null, side_index: null, channels: startChannels(paid), webhook_url: null, quiet_hours: null, last_fired_at: null,
  query: p.rule.query as AlertRule["query"],
});

/** The patch that puts phone alerts on a switch's rule that hasn't got them (made before Dec 23), or null. Other channels stay as they are:
 *  an email unsubscribe is never undone. */
export const addPhone = (r: Pick<AlertRule, "query" | "channels">): Pick<AlertRule, "channels"> | null =>
  presetOf(r) && !r.channels.includes("push") ? { channels: [...r.channels, "push"] } : null;

/** A changed price or level is a new question: the server's once-a-day rest (lib/alerts-server.ts) starts over. */
export const newTarget = (r: Pick<AlertRule, "threshold">, threshold: number | null): { last_fired_at: null } | null =>
  r.threshold === threshold ? null : { last_fired_at: null };
