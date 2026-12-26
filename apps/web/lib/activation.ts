import "server-only";
// T-276 admin activation: stamp profiles.first_bets_at once, on a signed-in user's first Best bets render.
// Best effort and after the response: before the owner applies 20261119000500_first_bets_visit.sql the column is
// missing, the update fails and nothing else changes. Service role, because the column is server-owned.
import { after } from "next/server";
import { adminEnabled, supabaseAdmin } from "@/lib/auth/server";

/** Accounts this server instance has already asked the database to stamp. The stamp is written once per account (`first_bets_at is
 *  null`), but it was *asked for* on every render of Best bets, and the bottom tabs load that page behind every other page: one database
 *  write for every page a signed-in visitor opened, for ever, to change nothing (Dec 26). Now once per account per instance. */
const asked = new Set<string>();
const ASKED_MAX = 5_000;
/** Test hook. */
export const _forgetAsked = () => asked.clear();

export function markFirstBetsVisit(userId: string, now = new Date()): void {
  if (!adminEnabled() || asked.has(userId)) return;
  if (asked.size >= ASKED_MAX) asked.clear();   // a long-lived instance: start over rather than grow (each account is then asked once more)
  asked.add(userId);
  after(async () => {
    try {
      const { error } = await supabaseAdmin().from("profiles").update({ first_bets_at: now.toISOString() }).eq("user_id", userId).is("first_bets_at", null);
      if (error) asked.delete(userId);   // not written (or the column is not there yet): the next visit asks again, as before
    } catch { asked.delete(userId); /* counts only; never break the page */ }
  });
}

/** Nov 21: whether the "Choose your topics" nudge shows, decided on the server so it is in the first HTML. Drawn only
 *  after the profile loaded, it popped in about a second late and pushed every card down 62 px, so a tap aimed at a
 *  card landed on the gap. null = can't tell here (no admin access, a failed read): the client decides as before. */
export async function nudgeOnServer(userId: string | null, local: boolean): Promise<boolean | null> {
  if (!userId) return local ? true : null;   // demo / no accounts: the profile lives in this browser and starts empty
  if (!adminEnabled()) return null;
  try {
    const { data, error } = await supabaseAdmin().from("profiles").select("onboarded_at, favorite_topics").eq("user_id", userId).maybeSingle();
    if (error) return null;
    return !data?.onboarded_at && !(data?.favorite_topics?.length);
  } catch {
    return null;
  }
}
