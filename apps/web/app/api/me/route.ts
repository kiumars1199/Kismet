// Who am I + plan (docs/08 useEntitlements). Polled by the checkout success page, so never cached.
import { cookies } from "next/headers";
import { isAdminEmail } from "@/lib/admin/core";
import { adminEnabled, authEnabled, getMe, getUser, meFor, supabaseAdmin, supabaseServer } from "@/lib/auth/server";
import { authDown, holdsSession } from "@/lib/auth/service-down";
import { TOPICS_COOKIE } from "@/lib/filters/default-topics";
import { syncTopicsCookie } from "@/lib/repo/server";
import { billingMode } from "@/lib/billing/stripe";
import { DEMO_MODE } from "@/lib/config";
import { navFeatures } from "@/lib/beta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The saved topics for the hint cookie; null when they can't be read (the hint then stays as it is). */
async function topicsRow(userId: string): Promise<Record<string, unknown> | null> {
  if (!adminEnabled()) return null;
  try {
    const full = await supabaseAdmin().from("profiles").select("favorite_topics, topics_off").eq("user_id", userId).maybeSingle();
    // before the topics_off migration the column is missing: fall back to the topics alone
    return full.error ? (await supabaseAdmin().from("profiles").select("favorite_topics").eq("user_id", userId).maybeSingle()).data : full.data;
  } catch { return null; }
}

export async function GET() {
  let user = DEMO_MODE ? null : await getUser();
  // "Nobody" for a browser that holds a session: ended, or the account service gave no answer? getUser() can't say (it reads both as
  // nobody). The page took "nobody" as final, so one bad moment there turned a signed-in page into the signed-out one for the rest of
  // the visit: "Log in" in the header, Free's locks, the topics forgotten (Dec 26). Asked once more, only in this case. No answer again:
  // 503, which the page reads as "not known yet" and asks again (lib/me.ts), keeping what it shows.
  if (!user && !DEMO_MODE && authEnabled() && holdsSession((await cookies()).getAll().map((c) => c.name))) {
    const again = await (await supabaseServer()).auth.getUser().catch(() => ({ data: { user: null }, error: { name: "AuthRetryableFetchError" } }));
    if (again.data.user) user = await getUser();
    else if (authDown(again.error)) {
      return Response.json({ error: "Couldn't check your sign-in just now." }, { status: 503, headers: { "Cache-Control": "private, no-store", "Retry-After": "5", Vary: "Cookie" } });
    }
  }
  // The plan and the topics are read at the same time, not one after the other (Dec 26): every signed-in page load waits for this answer.
  const [me, row] = await Promise.all([DEMO_MODE ? getMe() : meFor(user), user ? topicsRow(user.id) : null]);
  // F5: the profile is the source of truth. Every call rewrites the hint cookie from it (a change made on another
  // device, a new browser, another account on this one), and a signed-out call drops it.
  if (!user) (await cookies()).delete(TOPICS_COOKIE);
  else if (row) {
    try {
      // the session may have ended while the profile was read (sign-out in another tab): never write the hint then.
      // Who is there, asked again; not their plan too: that was read a second time on every signed-in page load, and thrown away.
      if ((await getUser())?.id === user.id) await syncTopicsCookie(user.id, row);
      else (await cookies()).delete(TOPICS_COOKIE);
    } catch { /* best effort */ }
  }
  return Response.json(
    // admin: decided here on the server from ADMIN_EMAILS; only shows or hides the header link (/admin checks again)
    { ...me, demo: DEMO_MODE, auth: authEnabled(), billing: billingMode() !== null, admin: isAdminEmail(me.user, process.env.ADMIN_EMAILS, DEMO_MODE), nav: navFeatures(me) },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } },
  );
}
