// Who gets the morning email in this run: everyone who asked for it and has not had today's. Server only.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { meOf } from "@/lib/auth/server";
import { readPages } from "@/lib/pages";
import type { DigestUser } from "./digest";

type P = { user_id: string; favorite_topics: string[] | null; paused_until?: string | null; timezone?: string | null };
const AT_ONCE = 10;

/** Dec 25: one read, which the database cuts at 1,000 people, and then two lookups each, one person after another: the 60 seconds were gone before
 *  the first email once a few hundred had asked for it. */
export async function digestUsers(db: SupabaseClient, now = Date.now()): Promise<DigestUser[]> {
  const day = new Date(now).toISOString().slice(0, 10);
  const [all, had] = await Promise.all([
    readPages<P>((a, b) => db.from("profiles").select("user_id, favorite_topics, paused_until, timezone").eq("digest_opt_in", true).order("user_id").range(a, b), "profiles"),
    readPages<{ user_id: string }>((a, b) => db.from("digest_emails").select("user_id").eq("day", day).order("user_id").range(a, b), "digest_emails"),
  ]);
  const done = new Set(had.map((x) => x.user_id)), left = all.filter((p) => !done.has(p.user_id));
  const one = async (p: P): Promise<DigestUser | null> => {
    const [who, sub] = await Promise.all([db.auth.admin.getUserById(p.user_id), db.from("subscriptions").select("*").eq("user_id", p.user_id).maybeSingle()]);
    const u = who.data.user, email = u?.email;
    if (!email) return null;
    return { user_id: p.user_id, email, topics: p.favorite_topics ?? [], tier: meOf({ id: p.user_id, email, verified: !!u.email_confirmed_at }, sub.error ? null : sub.data).tier,
      paused_until: p.paused_until ?? null, timezone: p.timezone ?? null };
  };
  const out: DigestUser[] = [];
  for (let i = 0; i < left.length; i += AT_ONCE) out.push(...(await Promise.all(left.slice(i, i + AT_ONCE).map(one))).filter((u) => u !== null));
  return out;
}
