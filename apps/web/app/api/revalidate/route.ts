// POST /api/revalidate (T-295): ops/upload.py calls it after each publish, so the prerendered pages
// (lib/static-routes.ts STATIC_PAGES) show the new scan within seconds instead of after their 300 s window.
// Auth: `Authorization: Bearer $REVALIDATE_SECRET` (falls back to CRON_SECRET), constant time (lib/cron.ts).
// No secret configured = every request is refused. Excluded from middleware.ts (no session, no account wall).
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { cronAuthorized, unauthorized } from "@/lib/cron";
import { resetTop } from "@/lib/data/top";
import { warmLanding, warmLists } from "@/lib/data/warm";
import { STATIC_PAGES } from "@/lib/static-routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  if (!cronAuthorized(req, process.env.REVALIDATE_SECRET || process.env.CRON_SECRET)) return unauthorized();
  resetTop();   // this instance re-reads top.json, counts.json and backtest.json when it regenerates
  after(warmLists);   // Today's lists, once the uploader has its answer
  const warmed = await warmLanding();   // the new scan is ready before the old pages go
  for (const p of STATIC_PAGES) revalidatePath(p);
  return Response.json({ revalidated: STATIC_PAGES, warmed, at: Math.floor(Date.now() / 1000) }, { headers: { "Cache-Control": "private, no-store" } });
}
