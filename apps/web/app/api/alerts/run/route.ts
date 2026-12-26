// /api/alerts/run — server alert evaluator, Vercel Cron (docs/05 F-11, docs/10 T-45, apps/web/vercel.json).
// Every kind, once a day ("0 13 * * *"); /api/alerts/run/soon checks the time-sensitive kinds every 10 minutes. The alerts page
// says both (#23/#64): change that copy if a schedule changes.
// Vercel Cron sends GET; POST is kept for manual runs and the post-scan trigger. Both need the cron secret.
// Evaluates every user's enabled Supabase alert_rules with the service role (lib/alerts-server.ts).
import { alertsRun } from "@/lib/alerts-run";
import { kindsFromQuery } from "@/lib/alerts-server";
import { cronAuthorized, unauthorized } from "@/lib/cron";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(req: Request): Promise<Response> {
  if (!cronAuthorized(req)) return unauthorized();
  const kinds = kindsFromQuery(req.url);
  if (kinds === null) return Response.json({ error: "unknown kind" }, { status: 400 });
  return alertsRun(kinds ? "bigtrade" : "all");
}

export const GET = run;
export const POST = run;
