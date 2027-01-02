// T-adm1: a campaign link (/admin/share). A live link counts the scan (a refresh or second scan from the same browser
// within SCAN_DEDUPE_S doesn't), remembers the link for 30 days for the sign-up (first touch: an earlier campaign
// cookie is kept), then sends the visitor to the front page (/: one button to sign up, 3 real bets; Dec 7, owner: /about is only the explainer;
// the button leads to /signup with Google or email; Gate 2: a bare sign-up form lost TikTok visitors). The cookie carries the slug through whichever sign-up they pick, so
// it still counts for the link; after it, onboarding, then Best bets at /. An archived, unknown or malformed slug, or no campaign tables yet, goes to / without an error.
// Stores nothing about the visitor (no IP, user agent or URL). Never touches the personal invite cookie (me_invite).
import { NextResponse } from "next/server";
import { clientKey, rateLimit } from "@/lib/abuse";
import { COOKIE_OPTIONS, adminEnabled, supabaseAdmin } from "@/lib/auth/server";
import { CAMPAIGN_COOKIE, CAMPAIGN_DAYS, SCAN_COOKIE, SCAN_DEDUPE_S, isCampaignSlug, isPrefetch, scanDecision } from "@/lib/campaigns/core";
import { recordScan } from "@/lib/campaigns/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cookieOf = (req: Request, name: string) =>
  (req.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const go = (path: string) => {
    const r = NextResponse.redirect(new URL(path, req.url), 307);
    r.headers.set("Cache-Control", "private, no-store");
    r.headers.set("X-Robots-Tag", "noindex");
    return r;
  };
  if (!isCampaignSlug(slug) || !adminEnabled()) return go("/");

  const decision = scanDecision({
    slug, method: req.method, prefetch: isPrefetch(req.headers),
    lastScan: cookieOf(req, SCAN_COOKIE), campaign: cookieOf(req, CAMPAIGN_COOKIE),
  });
  const counted = decision.count && !(await rateLimit("campaign_scan", clientKey(req)).catch(() => null));
  let live = false;
  try {
    live = await recordScan(supabaseAdmin(), slug, counted);
  } catch (e) {
    console.error("[campaigns] /j lookup failed:", e instanceof Error ? e.message : e);   // e.g. the migration isn't applied yet
  }
  if (!live) return go("/");

  const res = go("/");
  if (counted) res.cookies.set(SCAN_COOKIE, slug, { ...COOKIE_OPTIONS, maxAge: SCAN_DEDUPE_S });
  if (decision.attribute) res.cookies.set(CAMPAIGN_COOKIE, slug, { ...COOKIE_OPTIONS, maxAge: CAMPAIGN_DAYS * 86_400 });
  return res;
}
