// GET /api/warm: every 2 minutes (apps/web/vercel.json). Needs the cron secret.
// The front page is stored ready-made and rebuilt behind whoever opens it, so after a quiet spell the next visitor saw prices from the last
// visit: 7 minutes old and a point off Kalshi on Dec 23. This opens it instead, so it is never more than about 2 minutes old.
// /api/meta has a server load the bets themselves (both scans and the Kalshi list). After each site update the first person to tap a filter waited
// 5 to 7 s for that (Dec 26). A server that already holds the scan only asks a 2 KB file whether there is a newer one.
// The made-up event link has a server read the small file behind shared links (lib/data/teasers.ts), which a visitor waited 1-2 s for.
// /status counts all the bets for a few numbers every server shares. Left alone for 3 minutes they are counted again while the visitor waits: 3.9 s and
// 4.6 s on Dec 26 and 27. Opened here, they are never that old. Last, so a server that has just loaded the bets can do the counting.
import { cronAuthorized, unauthorized } from "@/lib/cron";
import { siteUrl } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const WARM_PATHS = ["/", "/event/0", "/api/meta"] as const;

const AFTER = "/status";

const open = async (path: string, maxMs = 30_000) => {
  const t = Date.now();
  try {
    const r = await fetch(siteUrl() + path, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(maxMs), headers: { "User-Agent": "kismet-warm" } });
    await r.arrayBuffer();
    return { path, status: r.status, cache: r.headers.get("x-vercel-cache"), ms: Date.now() - t };
  } catch (e) {
    console.warn(`[warm] ${path}: ${(e as Error).name}`);   // the next run tries again
    return { path, status: null, cache: null, ms: Date.now() - t };
  }
};

export const GET = async (req: Request): Promise<Response> =>
  cronAuthorized(req) ? Response.json({ opened: [...await Promise.all(WARM_PATHS.map((p) => open(p))), await open(AFTER, 25_000)] }, { headers: { "Cache-Control": "private, no-store" } }) : unauthorized();
