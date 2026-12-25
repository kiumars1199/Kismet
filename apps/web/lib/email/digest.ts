// F12: morning digest run (cron: /api/digest/run, daily). Opted-in users only (profiles.digest_opt_in, default off).
// The bets are the same flags for everyone: computed once per topic set from the user's own chosen topics, never from
// their positions. One email per user per UTC day (digest_emails claim, released if the send fails).
// Pure over injected deps so tests use a fake send; the route wires Supabase + the existing sendEmail.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPaused } from "@/lib/account/pause";
import type { Tier } from "@/lib/entitlements";
import { digestEmail, MAX_DIGEST_BETS, type DigestBet } from "./digest-templates";
import { digestUnsubscribeUrl, sendEmail, type Email } from "./index";

/** Someone who asked for the morning email, as the list knows them; their address and plan are looked up when it is their turn. */
export interface DigestPerson { user_id: string; topics: string[]; paused_until?: string | null; timezone?: string | null }
export interface DigestUser extends DigestPerson { email: string; tier: Tier }
export interface DigestDeps {
  users: () => Promise<DigestPerson[]>;
  /** Address and plan; null when the account has no address. */
  who: (p: DigestPerson) => Promise<Pick<DigestUser, "email" | "tier"> | null>;
  /** Top flags for a topic set (empty = no topic filter), already limited to MAX_DIGEST_BETS. Paid users share one list per
   *  topic set (the live top bets); a Free user's list is their own daily Free sample, so it is asked for per user. */
  betsFor: (topics: string[], user: DigestUser) => Promise<DigestBet[]>;
  claim: (userId: string, day: string) => Promise<boolean>;
  release: (userId: string, day: string) => Promise<void>;
  send: (e: Email) => Promise<{ sent: boolean }>;
  unsubscribe: (userId: string) => string;
  timeZone?: string;
  clock?: () => number;
  wait?: (ms: number) => Promise<unknown>;
}

/** The run may take 60 s (app/api/digest/run); nobody new is started after this, so those in progress finish. */
const RUN_MS = 45_000;
const PEOPLE_AT_ONCE = 5;
/** Resend takes 10 requests a second for the whole account and refuses the rest: stay under it, with room for alerts. */
const SEND_GAP_MS = 150;

export const topicsKey = (topics: string[]) => [...new Set(topics)].sort().join("|");

/** Dec 26: every address and plan was looked up one after another before the first email went out: with a few hundred people the 60 seconds
 *  were over by then, and nobody got one. Now a few people at once, each looked up and sent to in turn, and each day starts with someone else,
 *  so when time runs out it is not always the same people left without. */
export async function runDigest(deps: DigestDeps, now = Date.now()): Promise<{ users: number; sent: number; skipped_no_bets: number; skipped_paused: number; failed: number; left: number }> {
  const clock = deps.clock ?? Date.now, wait = deps.wait ?? ((ms: number) => new Promise((ok) => setTimeout(ok, ms)));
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
  let sent = 0, skipped = 0, paused = 0, failed = 0;
  let nextSend = 0;
  const myTurn = async () => {
    const t = clock(), at = Math.max(t, nextSend);
    nextSend = at + SEND_GAP_MS;
    if (at > t) await wait(at - t);
  };
  const one = async (p: DigestPerson): Promise<void> => {
    if (isPaused(p.paused_until, now)) { paused++; return; }   // F8 self-pause: no email until it ends
    const found = await deps.who(p);
    if (!found) return;
    const u: DigestUser = { ...p, ...found };
    const bets = await betsOf(u);
    if (!bets.length) { skipped++; return; }   // nothing to say today: no empty email
    if (!(await deps.claim(u.user_id, day))) return;
    try {
      await myTurn();
      if ((await deps.send(digestEmail({ to: u.email, bets, unsubscribeUrl: deps.unsubscribe(u.user_id), now, timeZone: u.timezone ?? deps.timeZone, topics: u.topics.length > 0 }))).sent) { sent++; return; }
    } catch (e) {
      await deps.release(u.user_id, day).catch(() => {});
      throw e;
    }
    await deps.release(u.user_id, day).catch(() => {});   // email not configured: a later run can send
  };
  const at = users.length ? (Math.floor(now / 86_400_000) * 97) % users.length : 0;
  const order = [...users.slice(at), ...users.slice(0, at)];
  let next = 0;
  await Promise.all(Array.from({ length: PEOPLE_AT_ONCE }, async () => {
    while (next < order.length && clock() - t0 < RUN_MS) {
      try { await one(order[next++]!); } catch (e) {
        failed++;
        console.error("[digest] send failed:", e instanceof Error ? e.message : e);
      }
    }
  }));
  const left = order.length - next;
  if (left) console.warn(`[digest] out of time: ${left} of ${order.length} people left without today's email`);
  return { users: users.length, sent, skipped_no_bets: skipped, skipped_paused: paused, failed, left };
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
