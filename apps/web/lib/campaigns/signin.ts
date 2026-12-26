import "server-only";
// T-adm1: first sign-in hook. If this browser came through /j/<slug> (cookie me_campaign), attribute the new account
// to that campaign link. Runs next to the personal invite hook (lib/invites/signin.ts), which reads its own cookie: a
// sign-up that carries both credits the inviter and counts for the campaign. Best effort: never blocks sign-in.
import { cookies } from "next/headers";
import type { User } from "@supabase/supabase-js";
import { adminEnabled, supabaseAdmin } from "@/lib/auth/server";
import { CAMPAIGN_COOKIE, isCampaignSlug } from "./core";
import { attributeSignup } from "./server";

export async function recordCampaignFromCookie(user: User): Promise<void> {
  try {
    const jar = await cookies();
    const slug = jar.get(CAMPAIGN_COOKIE)?.value ?? "";
    if (!isCampaignSlug(slug) || !adminEnabled()) return;
    await attributeSignup(supabaseAdmin(), user.id, slug);
    jar.delete(CAMPAIGN_COOKIE);
  } catch (e) {
    console.error("[campaigns] could not attribute sign-up:", e instanceof Error ? e.message : e);
  }
}
