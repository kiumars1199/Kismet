import "server-only";
// T-adm1 campaign links, server side. Every function takes the service-role client (the caller has already passed the
// admin guard, or is /j/<slug> or the first sign-in), so tests can pass a fake. Tables and the counts function:
// supabase/migrations/20261201000000_campaign_links.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isCampaignSlug, type LinkStats } from "./core";

type Db = Pick<SupabaseClient, "from" | "rpc">;
export interface CampaignLink { id: string; slug: string; name: string; created_at: string; archived_at: string | null; created_by?: string | null }

async function bySlug(db: Db, slug: string, liveOnly: boolean): Promise<CampaignLink | null> {
  let q = db.from("campaign_links").select("id, slug, name, created_at, archived_at").eq("slug", slug);
  if (liveOnly) q = q.is("archived_at", null);
  const { data, error } = await q.limit(1);
  if (error) throw new Error(error.message);
  return ((data as CampaignLink[] | null) ?? [])[0] ?? null;
}

/** /j/<slug>: true when the link is live. Adds a scan row (link + time, nothing about the visitor) when `count`. */
export async function recordScan(db: Db, slug: string, count = true): Promise<boolean> {
  if (!isCampaignSlug(slug)) return false;
  const link = await bySlug(db, slug, true);
  if (!link) return false;
  if (count) {
    const { error } = await db.from("campaign_scans").insert({ link_id: link.id });
    if (error) console.error("[campaigns] scan not recorded:", error.message);
  }
  return true;
}

/** First sign-in: attribute the account to the link (first touch, once per user, ever). An archived link still gets
 *  the sign-up: the visitor scanned it while it was live. Throws on a database error (the caller logs it). */
export async function attributeSignup(db: Db, userId: string, slug: string): Promise<"attributed" | "already" | "unknown"> {
  if (!isCampaignSlug(slug)) return "unknown";
  const link = await bySlug(db, slug, false);
  if (!link) return "unknown";
  const { data, error } = await db.from("campaign_signups")
    .upsert({ user_id: userId, link_id: link.id }, { onConflict: "user_id", ignoreDuplicates: true }).select("user_id");
  if (error) throw new Error(error.message);
  return ((data as unknown[] | null)?.length ?? 0) > 0 ? "attributed" : "already";
}

/** Every link with scans and sign-ups today (since `today`, an ISO instant) and all time. Throws when the function is
 *  missing (migration not applied) so the page can say so. */
export async function listLinks(db: Db, today: string): Promise<LinkStats[]> {
  const { data, error } = await db.rpc("admin_campaign_links", { p_today: today });
  if (error) throw new Error(error.message);
  return (data as LinkStats[] | null) ?? [];
}

export async function createLink(db: Db, l: { name: string; slug: string; by: string }): Promise<{ ok: true; link: CampaignLink } | { ok: false; error: "taken" }> {
  const { data, error } = await db.from("campaign_links").insert({ name: l.name, slug: l.slug, created_by: l.by }).select("id, slug, name, created_at, archived_at, created_by").single();
  if (error?.code === "23505") return { ok: false, error: "taken" };
  if (error || !data) throw new Error(error?.message ?? "no row");
  return { ok: true, link: data as CampaignLink };
}

/** Archive a live link. null when there's no such live link. */
export async function archiveLink(db: Db, id: string): Promise<CampaignLink | null> {
  const { data, error } = await db.from("campaign_links").update({ archived_at: new Date().toISOString() })
    .eq("id", id).is("archived_at", null).select("id, slug, name, created_at, archived_at");
  if (error) throw new Error(error.message);
  return ((data as CampaignLink[] | null) ?? [])[0] ?? null;
}
