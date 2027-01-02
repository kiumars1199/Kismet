// /api/data/* handlers: the signed-in user's rows via Supabase with RLS (SupabaseRepo's backend).
// Quotas per tier are enforced here, not only in the UI (docs/08 LIMITS).
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { after } from "next/server";
import { COOKIE_OPTIONS, adminEnabled, authEnabled, getTier, sameOrigin, supabaseAdmin, supabaseServer } from "@/lib/auth/server";
import { TOPICS_COOKIE, TOPICS_COOKIE_MAX_AGE, topicsCookieValue } from "@/lib/filters/default-topics";
import { readJson } from "@/lib/body";
import { isAppToken } from "@/lib/auth/app-token";
import { authDown } from "@/lib/auth/service-down";
import { readPages } from "@/lib/pages";
import { can, quota, type QuotaKey, type Tier } from "@/lib/entitlements";
import { PROFILE_PATCH, ROW, isCollection } from "./schemas";
import { DEFAULT_PROFILE, type AlertEvent, type CollectionName, type Profile } from "./types";

const MAX_BODY = 256 * 1024;
const err = (status: number, error: string, extra: object = {}) => Response.json({ error, ...extra }, { status });
const QUOTA: Partial<Record<CollectionName, QuotaKey>> = {
  presets: "presets", dashboards: "dashboards", watchlist: "watchlist", alert_rules: "alert_rules",
};

type Ctx = { db: SupabaseClient; userId: string; /** The verified account's email ("" when it has none). */ email?: string };

/** Signed-in + same-origin (for writes) guard. */
export async function withUser(req: Request, fn: (ctx: Ctx) => Promise<Response>): Promise<Response> {
  if (!authEnabled()) return err(404, "Accounts are off");
  if (req.method !== "GET" && !sameOrigin(req)) return err(403, "Bad origin");
  const db = await supabaseServer();
  let { data, error } = await db.auth.getUser();
  // No answer from the account service is not "signed out" (Dec 26): asked once more, as middleware.ts and /api/me do. "Sign in first"
  // (401) makes the page say "You're signed out, so that wasn't saved" or open Log in, to someone who is signed in. Still no answer:
  // "try again" (503), which the page shows as a save that did not go through.
  if (!data.user && authDown(error)) ({ data, error } = await db.auth.getUser());
  if (!data.user && authDown(error)) return Response.json({ error: "Couldn't check your sign-in just now. Try again in a moment." }, { status: 503, headers: { "Retry-After": "5" } });
  if (!data.user || isAppToken((await db.auth.getSession()).data.session?.access_token)) return err(401, "Sign in first");   // T-280
  try { return await fn({ db, userId: data.user.id, email: data.user.email ?? "" }); } catch (e) {
    if (!(e instanceof ReadFailed)) throw e;
    console.error("[api/data]", e.message);
    return err(503, "Couldn't load your account. Try again.");
  }
}
class ReadFailed extends Error {}

/** JSON body, read in chunks up to MAX_BODY (RT-12): undefined when malformed, TOO_LARGE past the cap. */
export const readBody = (req: Request): Promise<unknown> => readJson(req, MAX_BODY);

/** DB row → client row (drop user_id; bigserial ids as strings like LocalRepo's). */
export const out = (r: Record<string, unknown>) => {
  const { user_id: _u, ...rest } = r;
  return typeof rest.id === "number" ? { ...rest, id: String(rest.id) } : rest;
};

const PROFILE_KEYS = Object.keys(DEFAULT_PROFILE) as (keyof Profile)[];
export const profileOut = (r: Record<string, unknown> | null): Profile =>
  ({ ...DEFAULT_PROFILE, ...Object.fromEntries(PROFILE_KEYS.filter((k) => r?.[k] != null).map((k) => [k, r![k]])) }) as Profile;

/** Everything of the user's, oldest first. Read newest first and in pages: one read stops at 1,000 rows, so the newest bets and alerts were the ones
 *  left out. A read that failed is an error, never an empty list: "no bets yet" was said to someone who had bets (Dec 23). */
/** Alerts the site itself loads: the newest ones, over three months at the most a day can bring (5). Every visit used to download every alert ever
 *  sent, so the site got slower the longer someone used it (Dec 26). The account export still has all of them. */
export const ALERTS_LOADED = 500;
export async function readAll({ db }: Ctx, opts: { allAlerts?: boolean } = {}) {
  const names = ["presets", "dashboards", "watchlist", "alert_rules", "alert_events", "journal"] as const;
  const failed = (e: Error): never => { throw new ReadFailed(e.message); };
  const [profile, ...lists] = await Promise.all([
    db.from("profiles").select("*").maybeSingle().then((r) => (r.error ? failed(new Error(`profiles read: ${r.error.message}`)) : r.data)),
    ...names.map((t) => t === "alert_events" && !opts.allAlerts
      ? Promise.resolve(db.from(t).select("*").order("fired_at", { ascending: false }).order("id", { ascending: false }).range(0, ALERTS_LOADED - 1))
        .then((r) => (r.error ? failed(new Error(`${t} read: ${r.error.message}`)) : (r.data ?? []) as Record<string, unknown>[]))
      : readPages<Record<string, unknown>>((from, to) => db.from(t).select("*")
      .order(t === "alert_events" ? "fired_at" : t === "journal" ? "placed_at" : "created_at", { ascending: false }).order("id", { ascending: false }).range(from, to), t).catch(failed)),
  ]);
  return {
    profile: profileOut(profile),
    ...Object.fromEntries(names.map((n, i) => [n, lists[i]!.reverse().map(out)])),
  };
}

/** The plan's limit in words: "Your plan allows 0" said neither what nor what to do (Dec 23). */
const THINGS: Partial<Record<string, [one: string, many: string]>> = {
  presets: ["saved view", "saved views"], dashboards: ["dashboard", "dashboards"], watchlist: ["bet in My list", "bets in My list"], alert_rules: ["alert", "alerts"],
};
export const limitText = (name: string, limit: number): string => {
  const [one, many] = THINGS[name] ?? ["of these", "of these"];
  return limit === 0 ? `${many[0]!.toUpperCase()}${many.slice(1)} come with Pro.` : `Your plan includes ${limit} ${limit === 1 ? one : many}.`;
};

/** The database's own plan check can be stricter than the plan: it doesn't know admins have Premium (ADMIN_EMAILS), so it counted
 *  Marc's account as Free and refused every alert, and it still holds the old 20 / 100 alert limits (Dec 23). Paid plans only, and only when
 *  the plan checked above really allows more than the database's number: a race at the plan's own limit is still refused. */
function staleDbPlan(tier: Tier, name: string, key: QuotaKey | undefined, error: { code?: string; message?: string; hint?: string | null }): boolean {
  if (tier === "free") return false;
  if (error.message?.startsWith("plan_quota")) return !!key && !!error.hint && quota(tier, key) > Number(error.hint);
  return name === "journal" && error.code === "42501";   // its insert policy asks the database for the plan; can(tier, "journal") passed above
}

/** Insert one row after validation and the tier's quota. 409 on unique violation (LocalRepo's UniqueViolation). */
export async function insertRow(ctx: Ctx, name: string, body: unknown): Promise<Response> {
  if (!isCollection(name)) return err(404, "Unknown collection");
  const parsed = ROW[name].safeParse(body);
  if (!parsed.success) return err(400, "Invalid row");
  const row: Record<string, unknown> = { ...parsed.data };
  if (name === "alert_events") delete row.id;   // bigserial

  // The same save sent twice (its answer was lost, lib/ask.ts) names the same id: give back the row it made, instead of a refusal
  const mine = async () => {
    const { data: had } = typeof row.id === "string" ? await ctx.db.from(name).select("*").eq("id", row.id).eq("user_id", ctx.userId).maybeSingle() : { data: null };
    return had ? Response.json(out(had)) : null;
  };

  const tier = await getTier();
  if (name === "journal" && !can(tier, "journal")) return err(403, "My bets is part of Pro", { upgrade: true });
  const key = QUOTA[name];
  if (key) {
    const limit = quota(tier, key);
    if (limit !== Infinity) {
      const { count } = await ctx.db.from(name).select("id", { count: "exact", head: true });
      if ((count ?? 0) >= limit) return (await mine()) ?? err(403, limitText(name, limit), { upgrade: true, limit });
    }
  }
  // The count above is the fast path; the database trigger (plan_quota, RT-08) is the exact one under races.
  let { data, error } = await ctx.db.from(name).insert(row).select("*").single();
  if (error && adminEnabled() && staleDbPlan(tier, name, key, error)) {
    ({ data, error } = await supabaseAdmin().from(name).insert({ ...row, user_id: ctx.userId }).select("*").single());
  }
  if (error?.message?.startsWith("plan_quota")) {
    const limit = Number(error.hint) || (key ? quota(tier, key) : 0);
    return (await mine()) ?? err(403, limitText(name, limit), { upgrade: true, limit });
  }
  if (error) return error.code === "23505" ? (await mine()) ?? err(409, "unique_violation") : err(400, "Couldn't save");
  const saved = out(data);
  // sent after the answer, and loaded only then: saving a bet never waits for the alert code
  if (name === "alert_events" && can(tier, "alerts") && adminEnabled())
    after(async () => (await import("@/lib/alerts-run")).sendSavedAlert(ctx.userId, tier, saved as unknown as AlertEvent));
  return Response.json(saved);
}

export async function updateRow({ db }: Ctx, name: string, id: string, body: unknown): Promise<Response> {
  if (!isCollection(name)) return err(404, "Unknown collection");
  const parsed = ROW[name].partial().safeParse(body);
  if (!parsed.success) return err(400, "Invalid change");
  const { id: _id, created_at: _c, ...patch } = parsed.data as Record<string, unknown>;
  if (name === "presets") patch.updated_at = new Date().toISOString();
  const { data, error } = await db.from(name).update(patch).eq("id", id).select("*").maybeSingle();
  if (error) return error.code === "23505" ? err(409, "unique_violation") : err(400, "Couldn't save");
  return Response.json(data ? out(data) : null);
}

export async function deleteRow({ db }: Ctx, name: string, id: string): Promise<Response> {
  if (!isCollection(name)) return err(404, "Unknown collection");
  const { error } = await db.from(name).delete().eq("id", id);
  if (error) return err(400, "Couldn't remove");   // it was answered as removed whatever the database said, and came back on the next visit (Dec 26)
  return new Response(null, { status: 204 });
}

export async function patchProfile({ db, userId }: Ctx, body: unknown): Promise<Response> {
  const parsed = PROFILE_PATCH.safeParse(body);
  if (!parsed.success) return err(400, "Invalid settings");
  const { data, error } = await db.from("profiles").update(parsed.data).eq("user_id", userId).select("*").maybeSingle();
  if (error) return err(400, "Couldn't save");
  await syncTopicsCookie(userId, data);
  return Response.json(profileOut(data));
}

/** F5: remember the saved topics (and whether the "Your topics" pill was cleared) in a server-set cookie, so middleware
 *  can send a bare /bets to the filtered view without a database call (lib/filters/default-topics.ts). */
export async function syncTopicsCookie(userId: string, row: Record<string, unknown> | null): Promise<void> {
  if (!row) return;
  try {
    const fav = Array.isArray(row.favorite_topics) ? (row.favorite_topics as unknown[]).filter((x): x is string => typeof x === "string") : [];
    (await cookies()).set(TOPICS_COOKIE, topicsCookieValue(userId, fav, row.topics_off === true), { ...COOKIE_OPTIONS, maxAge: TOPICS_COOKIE_MAX_AGE });
  } catch { /* not in a request context (tests): nothing to set */ }
}

/** F5: the saved topics straight from the profile (the source of truth; the cookie is only a hint). Empty on any failure. */
/** UI v2: the payout the user likes (onboarding), for the range tab Best bets opens on. null: none saved, or unreadable. */
export async function profilePayoutPref(userId: string): Promise<"safer" | "mid" | "big" | null> {
  try {
    const { data } = await supabaseAdmin().from("profiles").select("payout_pref").eq("user_id", userId).maybeSingle();
    const v = data?.payout_pref;
    return v === "safer" || v === "mid" || v === "big" ? v : null;
  } catch { return null; }
}

export async function profileTopics(userId: string): Promise<string[]> {
  try {
    const { data } = await supabaseAdmin().from("profiles").select("favorite_topics").eq("user_id", userId).maybeSingle();
    return Array.isArray(data?.favorite_topics) ? (data.favorite_topics as unknown[]).filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}

/** First sign-in import of localStorage data (docs/08). Rows that clash or break a quota are skipped. */
export async function importLocal(ctx: Ctx, body: unknown): Promise<Response> {
  if (!body || typeof body !== "object") return err(400, "Invalid import");
  const counts: Record<string, number> = {};
  const { profile, ...cols } = body as Record<string, unknown>;
  if (profile) {
    const p = PROFILE_PATCH.safeParse(profile);
    if (p.success) await ctx.db.from("profiles").update(p.data).eq("user_id", ctx.userId);
  }
  for (const [name, rows] of Object.entries(cols)) {
    if (!isCollection(name) || !Array.isArray(rows)) continue;
    counts[name] = 0;
    for (const r of rows.slice(0, 500)) {
      const res = await insertRow(ctx, name, r);
      if (res.ok) counts[name]++;
    }
  }
  return Response.json({ imported: counts });
}
