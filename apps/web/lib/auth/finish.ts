// What every sign-in does once Supabase has a session (magic link / Google callback, password sign-in): closed
// sign-ups drop a brand-new account, the 18+/Terms acceptance is stored on first sign-in, then onboarding for
// new users (not on the way to a trial's checkout: ./after-signin.ts) or the `next` page. Returns the path to go to (an /login?error=… path on refusal, signed out).
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isAdminEmail } from "@/lib/admin/core";
import { adminEnabled, supabaseAdmin } from "@/lib/auth/server";
import { recordInviteFromCookie, settleInvitesOnSignIn } from "@/lib/invites/signin";
import { recordCampaignFromCookie } from "@/lib/campaigns/signin";
import { onFirstSignIn } from "@/lib/email/lifecycle";
import { DEMO_MODE } from "@/lib/config";
import { syncTopicsCookie } from "@/lib/repo/server";
import { getSettings } from "@/lib/settings";
import { afterSignIn } from "./after-signin";
import { clientRetried } from "@/lib/db-retried";

export async function finishSignIn(supabase: SupabaseClient, user: User, next: string, termsAt: () => Promise<string | null>): Promise<string> {
  const back = (error: string) => `/login?error=${error}&next=${encodeURIComponent(next)}`;
  const out = async (error: string) => { await supabase.auth.signOut({ scope: "local" }).catch(() => {}); return back(error); };
  const readProfile = () => supabase.from("profiles").select("accepted_terms_at, onboarded_at").eq("user_id", user.id).maybeSingle();
  let read = await readProfile();
  if (read.error && !clientRetried(read.status)) read = await readProfile();
  // The profile could not be read, after another try by us or by the database client itself (the database had a bad moment). Going on meant "a brand-new account": someone coming back was
  // sent through setup again, counted as a new sign-up, welcomed by email again, and the day they accepted the Terms was overwritten with
  // today, or they were told to tick a box they ticked long ago (Dec 26). No answer is not "new here": try again in a minute.
  if (read.error) {
    console.error("[auth] profile not read at sign-in", read.error.message);
    return out("unavailable");
  }
  const profile = read.data;
  // Sign-ups closed (T-142): an account just created (Google, or a password sign-up confirmed later) is removed
  // again. Magic links can't create one (shouldCreateUser: false). Admin emails are always let in.
  const created = Date.parse(user.created_at ?? "") || 0;
  if (!profile?.accepted_terms_at && Date.now() - created < 10 * 60_000 && !(await getSettings()).signups_open &&
      !isAdminEmail({ email: user.email, verified: !!user.email_confirmed_at }, process.env.ADMIN_EMAILS, DEMO_MODE)) {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    const { error: delErr } = await supabaseAdmin().auth.admin.deleteUser(user.id);
    if (delErr) console.error("[auth] closed sign-up cleanup failed", delErr.message);
    return back("closed");
  }
  if (!profile?.accepted_terms_at) {
    const at = await termsAt();
    if (!at) return out("terms");
    // Server-owned column (RT-11): the database refuses it from the user's own JWT, so the service role writes it.
    if (!adminEnabled()) return out("unavailable");
    const { error: saveErr } = await supabaseAdmin().from("profiles").update({ accepted_terms_at: at }).eq("user_id", user.id);
    if (saveErr) return out("unavailable");
    await recordInviteFromCookie(user);   // F13: a sign-up that came through /invite/<code>
    await recordCampaignFromCookie(user);   // T-adm1: and/or through a campaign link /j/<slug> (both count; never throws)
    await onFirstSignIn(user);   // T-299/T-300: funnel "signup_done" (+ welcome email); awaited, never throws
  }
  await settleInvitesOnSignIn(user);   // F13: a pending invite whose email is now confirmed counts; a deferred reward is asked for again
  // F5: a new device or a fresh sign-in has no topics hint yet: write it from the profile now, so the redirect to
  // Home / Best bets already opens filtered (the first signed-in render), not only after /api/me.
  if (adminEnabled()) {
    try {
      const full = await supabaseAdmin().from("profiles").select("favorite_topics, topics_off").eq("user_id", user.id).maybeSingle();
      const row = full.error ? (await supabaseAdmin().from("profiles").select("favorite_topics").eq("user_id", user.id).maybeSingle()).data : full.data;
      await syncTopicsCookie(user.id, row);
    } catch { /* best effort: /api/me writes it later */ }
  }
  return afterSignIn(next, !!profile?.onboarded_at);
}
