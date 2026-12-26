// F12: morning digest run (cron: /api/digest/run, three times a morning; the claim keeps it to one email a day). Opted-in users only (profiles.digest_opt_in, default off).
// The bets are the same flags for everyone: computed once per topic set from the user's own chosen topics, never from
// their positions. One email per user per UTC day (digest_emails claim, released if the send fails).
// Pure over injected deps so tests use a fake send; the route wires Supabase + the existing sendEmail.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPaused } from "@/lib/account/pause";
import type { Tier } from "@/lib/entitlements";
import { digestEmail, MAX_DIGEST_BETS, type DigestBet } from "./digest-templates";
import { digestUnsubscribeUrl, sendEmail, type Email } from "./index";

export interface DigestUser { user_id: string; email: string; topics: string[]; tier: Tier; paused_until?: string | null; timezone?: string | null }
export interface DigestDeps {
  users: () => Promise<DigestUser[]>;
  /** Top flags for a topic set (empty = no topic filter), already limited to MAX_DIGEST_BETS. Paid users share one list per
   *  topic set (the live top bets); a Free user's list is their own daily Free sample, so it is asked for per user. */
  betsFor: (topics: string[], user: DigestUser) => Promise<DigestBet[]>;
  claim: (userId: string, day: string) => Promise<boolean>;
  release: (userId: string, day: string) => Promise<void>;
  send: (e: Email) => Promise<{ sent: boolean }>;
  unsubscribe: (userId: string) => string;
  timeZone?: string;
}

export const topicsKey = (topics: string[]) => [...new Set(topics)].sort().join("|");

/** The job may run 60 s; no new email is started late in it: cut off between the claim and the send, a person would get none that day. Those left
 *  over, and those whose send failed, are the next run's (three a morning, vercel.json). */
const RUN_MS = 45_000;

export async function runDigest(deps: DigestDeps, now = Date.now(), clock: () => number = Date.now): Promise<{ users: number; sent: number; skipped_no_bets: number; skipped_paused: number; failed: number; left: number }> {
  const t0 = clock();
  const users = await deps.users();
  const day = new Date(now).toISOString().slice(0, 10);
  const cache = new Map<string, Promise<DigestBet[]>>();
  const betsOf = (u: DigestUser) => {
    const topics = [...new Set(u.topics)].sort();
    if (u.tier === "free") return deps.betsFor(topics, u).then((b) => b.slice(0, MAX_DIGEST_BETS));   // their own Free sample: never shared
    const k = topicsKey(topics);
    if (!cache.has(k)) cache.set(k, deps.betsFor(topics, u).then((b) => b.slice(0, MAX_DIGEST_BETS)));
    return cache.get(k)!;
  };
  let sent = 0, skipped = 0, paused = 0, failed = 0, done = 0;
  for (const u of users) {
    if (clock() - t0 >= RUN_MS) { console.warn(`[digest] out of time: ${users.length - done} people left for the next run`); break; }
    done++;
    try {
      if (isPaused(u.paused_until, now)) { paused++; continue; }   // F8 self-pause: no email until it ends
      const bets = await betsOf(u);
      if (!bets.length) { skipped++; continue; }   // nothing to say today: no empty email
      if (!(await deps.claim(u.user_id, day))) continue;
      try {
        if ((await deps.send({ ...digestEmail({ to: u.email, bets, unsubscribeUrl: deps.unsubscribe(u.user_id), now, timeZone: u.timezone ?? deps.timeZone, topics: u.topics.length > 0 }), onceKey: `digest/${u.user_id}/${day}` })).sent) { sent++; continue; }
      } catch (e) {
        await deps.release(u.user_id, day).catch(() => {});
        throw e;
      }
      await deps.release(u.user_id, day).catch(() => {});   // email not configured: a later run can send
    } catch (e) {
      failed++;
      console.error("[digest] send failed:", e instanceof Error ? e.message : e);
    }
  }
  return { users: users.length, sent, skipped_no_bets: skipped, skipped_paused: paused, failed, left: users.length - done };
}

/** digest_emails (supabase/migrations/20261122000400_digest.sql): service role only. */
export function supabaseDigestClaims(db: SupabaseClient) {
  return {
    claim: async (user_id: string, day: string) => {
      const { data, error } = await db.from("digest_emails").upsert({ user_id, day }, { onConflict: "user_id,day", ignoreDuplicates: true }).select("day");
      if (error) throw new Error(`digest_emails: ${error.message}`);   // migration not applied: send nothing
      return (data?.length ?? 0) > 0;
    },
    release: async (user_id: string, day: string) => { await db.from("digest_emails").delete().eq("user_id", user_id).eq("day", day); },
  };
}

export const defaultSend = sendEmail;
export const defaultUnsubscribe = digestUnsubscribeUrl;
