// /api/alerts/run/soon — the time-sensitive alerts (closing soon, price moves, a bet decided), every 10 minutes (apps/web/vercel.json).
// The daily run alone could only say "closes in 1 hour" for bets closing in the hour after it. Needs the cron secret.
import { alertsRun } from "@/lib/alerts-run";
import { cronAuthorized, unauthorized } from "@/lib/cron";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = async (req: Request): Promise<Response> => (cronAuthorized(req) ? alertsRun("soon") : unauthorized());
