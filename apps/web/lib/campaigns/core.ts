// T-adm1 campaign links (/admin/share, /j/<slug>), the pure parts: slug rules, cookie names, the scan decision and the
// start of "today" in the admin's zone. Server wiring: lib/campaigns/server.ts; tables:
// supabase/migrations/20261201000000_campaign_links.sql. No Node or Next imports (tests and client code use it).
import "@/lib/zod-jitless";
import { z } from "zod";

/** 2-32 chars: lowercase letters and digits, single hyphens inside (the migration's check constraint). */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MIN = 2, SLUG_MAX = 32, NAME_MAX = 60;
export const isCampaignSlug = (s: unknown): s is string => typeof s === "string" && s.length >= SLUG_MIN && s.length <= SLUG_MAX && SLUG.test(s);

/** "Purdue dorms" -> "purdue-dorms". '' when nothing usable is left. */
export function slugify(name: string): string {
  const s = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, SLUG_MAX).replace(/-+$/, "");
  return isCampaignSlug(s) ? s : "";
}

export const CampaignInput = z.object({
  name: z.string().trim().min(1, "Give the link a name").max(NAME_MAX, `Keep the name under ${NAME_MAX} characters`),
  slug: z.string().refine(isCampaignSlug, `The link can use lowercase letters, numbers and single hyphens, ${SLUG_MIN} to ${SLUG_MAX} characters`),
}).strict();

export const campaignUrl = (origin: string, slug: string) => `${origin.replace(/\/+$/, "")}/j/${slug}`;
/** kismetodds.com/j/purdue: the link as printed under the QR. */
export const displayUrl = (url: string) => url.replace(/^https?:\/\//, "");

/** HttpOnly cookies set by /j/<slug>. me_campaign is read once, at the first sign-in (lib/campaigns/signin.ts). */
export const CAMPAIGN_COOKIE = "me_campaign";
export const SCAN_COOKIE = "me_scan";
export const CAMPAIGN_DAYS = 30;   // same as the personal invite cookie
export const SCAN_DEDUPE_S = 5 * 60;   // a refresh (or a second scan by the same phone) within 5 minutes isn't a new scan

export interface ScanInput { slug: string; method: string; prefetch: boolean; lastScan: string | undefined; campaign: string | undefined }

/** Whether this visit counts as a scan, and whether it takes the attribution (first touch: an earlier link keeps it). */
export function scanDecision({ slug, method, prefetch, lastScan, campaign }: ScanInput): { count: boolean; attribute: boolean } {
  if (method !== "GET" || prefetch) return { count: false, attribute: false };
  return { count: lastScan !== slug, attribute: !isCampaignSlug(campaign) };
}

/** A browser or Next prefetch, not a person opening the link. */
export const isPrefetch = (h: Headers) =>
  h.has("next-router-prefetch") || /prefetch/i.test(h.get("sec-purpose") ?? "") || /prefetch/i.test(h.get("purpose") ?? "");

/** Midnight today in `zone` (UTC when unknown or invalid), as an ISO instant: where "today" starts for the counts. */
export function dayStart(now: number, zone: string | null | undefined): string {
  let tz = "UTC";
  try { if (zone) { new Intl.DateTimeFormat("en-US", { timeZone: zone }); tz = zone; } } catch { /* bad zone: UTC */ }
  const parts = (t: number) => Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(t).map((p) => [p.type, Number(p.value)])) as Record<string, number>;
  const offset = (t: number) => { const p = parts(t); return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - Math.floor(t / 1000) * 1000; };
  const p = parts(now);
  const guess = Date.UTC(p.year!, p.month! - 1, p.day!);   // local midnight read as UTC
  let t = guess - offset(guess);
  t = guess - offset(t);   // second pass: the offset at midnight itself (DST days)
  return new Date(t).toISOString();
}

export interface LinkStats {
  id: string; slug: string; name: string; created_at: string; archived_at: string | null;
  scans_today: number; scans_total: number; signups_today: number; signups_total: number;
}
