// Tier table (docs/01-product.md § Tiers, docs/08-auth-billing.md § Entitlements) as data.
// Server routes enforce; the UI mirrors with <UpgradeGate>. Infinity = unlimited.
import { demoFlag } from "@/lib/config";
import { currentMe, useMe } from "@/lib/me";
import { canBeta, type Gated } from "@/lib/beta";

/** Browser copy of DEMO_MODE, as lib/repo has it. Not imported from lib/repo: that pulls the local repo, its schemas
 *  and zod into the layout bundle every page loads (Header and MobileNav call useEntitlements; T-295). */
const DEMO_MODE = demoFlag(process.env.NEXT_PUBLIC_DEMO_MODE);

export type Tier = "free" | "pro" | "premium";

export type Feature =
  | "live_data" | "exact_edge" | "all_filters" | "full_execution" | "journal" | "csv_export"
  | "dashboards" | "alerts" | "push" | "webhooks" | "extension" | "combos";

export type QuotaKey = "presets" | "dashboards" | "watchlist" | "alert_rules" | "flags_revealed" | "rows" | "best_bets_day" | "checks_day" | "combo_legs";

const FEATURES: Record<Tier, readonly Feature[]> = {
  free: [],
  pro: ["live_data", "exact_edge", "all_filters", "full_execution", "journal", "csv_export",
    "dashboards", "alerts", "push"],
  premium: ["live_data", "exact_edge", "all_filters", "full_execution", "journal", "csv_export",
    "dashboards", "alerts", "push", "webhooks", "extension", "combos"],   // docs/19 P3: combos are Premium
};

/** M2b: Free sees the top 3 bets of each payout range (1.1–1.5x, 1.5–3x, 3x+), ranked by chance: the same for everyone on a
 *  scan, no shuffle (lib/data/respond.ts freeSample). Before, Free got a random 10 a day (docs/19 P3). Copy and server both read it. */
export const FREE_PER_RANGE = 3;
/** The most Free sees on one scan: three bets in each of the three payout ranges (fewer only when fewer exist). */
export const FREE_BEST_BETS_A_DAY = FREE_PER_RANGE * 3;
/** The one line every page uses for what Free gets. */
export const FREE_BETS_PHRASE = `the top ${FREE_PER_RANGE} bets in each payout range`;
/** The same, where someone meets it first (home, Pricing's opening line), with what a "payout range" is (owner, Jan 1): the three are
 *  named as setup names them (lib/payout-pref.ts). The short form stays in tables, plan lists and on Sign up, where the longer line
 *  pushed "Create account" off the first screen. */
export const FREE_BETS_EXPLAINED = `${FREE_BETS_PHRASE} (safer, middle and big payouts)`;
export const FREE_BETS_LINE = `${FREE_BETS_PHRASE[0]!.toUpperCase()}${FREE_BETS_PHRASE.slice(1)}`;

const QUOTAS: Record<Tier, Record<QuotaKey, number>> = {
  // rows: default rows per list request (site setting free_rows can change it); best_bets_day: Free Best bets a day
  // (docs/19 P3), fixed, so every page that states it and the server sample that enforces it say the same number;
  // combo_legs: legs per combo in the combo checker (owner, Dec 1: Free 3, Pro 4, Premium no limit)
  // alert_rules: no limit on Pro or Premium (owner, Dec 23)
  free: { presets: 1, dashboards: 0, watchlist: 10, alert_rules: 0, flags_revealed: 3, rows: 10, best_bets_day: FREE_BEST_BETS_A_DAY, checks_day: 1, combo_legs: 3 },
  pro: { presets: 25, dashboards: 3, watchlist: Infinity, alert_rules: Infinity, flags_revealed: Infinity, rows: Infinity, best_bets_day: Infinity, checks_day: Infinity, combo_legs: 4 },
  premium: { presets: Infinity, dashboards: Infinity, watchlist: Infinity, alert_rules: Infinity, flags_revealed: Infinity, rows: Infinity, best_bets_day: Infinity, checks_day: Infinity, combo_legs: Infinity },
};

/** Default Free delay (docs/01). The live value is site setting free_delay_min: read it with delayMin() (lib/settings-core). */
export const DELAY_MIN: Record<Tier, number> = { free: 15, pro: 0, premium: 0 };

const RANK: Record<Tier, number> = { free: 0, pro: 1, premium: 2 };
const asTier = (t: unknown): Tier => (t === "pro" || t === "premium" ? t : "free");

/** Plan from a subscriptions row: the higher of the webhook-written tier and an unexpired admin comp (T-140).
 *  A comp never lowers a paid plan; an expired or unknown comp is ignored. */
export function effectiveTier(
  row: { tier?: unknown; comp_tier?: unknown; comp_expires_at?: string | null } | null | undefined,
  now = Date.now(),
): Tier {
  const paid = asTier(row?.tier);
  const comp = asTier(row?.comp_tier);
  const exp = row?.comp_expires_at ? Date.parse(row.comp_expires_at) : Infinity;
  const live = comp !== "free" && !(exp <= now);
  return live && RANK[comp] > RANK[paid] ? comp : paid;
}

/** An admin comp (T-140) that is set and not expired: the account is a tester (beta access, lib/beta.ts). */
export function compLive(row: { comp_tier?: unknown; comp_expires_at?: string | null } | null | undefined, now = Date.now()): boolean {
  if (asTier(row?.comp_tier) === "free") return false;
  const exp = row?.comp_expires_at ? Date.parse(row.comp_expires_at) : Infinity;
  return !(exp <= now);
}

/** When the plan in effect is a gift that ends: its end time (ISO). Null when the plan is paid for, when the gift never ends, when it is
 *  over, or when a paid plan at least as high is what the account is really on. For the Account page's "runs until" (Dec 25: a one-month
 *  reward said nothing about ending). */
export function giftEnds(row: { tier?: unknown; comp_tier?: unknown; comp_expires_at?: string | null } | null | undefined, now = Date.now()): string | null {
  const exp = row?.comp_expires_at;
  if (!exp || !compLive(row, now) || !Number.isFinite(Date.parse(exp))) return null;
  return RANK[asTier(row?.comp_tier)] > RANK[asTier(row?.tier)] ? exp : null;
}

export const can = (tier: Tier, feature: Feature): boolean => FEATURES[tier].includes(feature);
export const quota = (tier: Tier, key: QuotaKey): number => QUOTAS[tier][key];

/** Client tier for display (server routes enforce). Demo mode has no auth or billing, so everyone is premium. */
export const clientTier = (): Tier => (DEMO_MODE ? "premium" : currentMe()?.tier ?? "free");

export function useEntitlements() {
  const me = useMe();
  const tier: Tier = DEMO_MODE ? "premium" : me?.tier ?? "free";
  const beta = DEMO_MODE || !!me?.beta;
  return {
    tier, beta,
    /** #40: false until /api/me answers. Until then `tier` reads "free"; never show an upsell on that guess. */
    known: DEMO_MODE || me !== null,
    can: (f: Feature) => can(tier, f),
    /** Beta-gated features (lib/beta.ts): display only, the server checks again. */
    canBeta: (f: Gated) => canBeta({ tier, beta }, f),
    quota: (k: QuotaKey) => quota(tier, k),
  };
}
