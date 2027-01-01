// T-295 (docs/OVERHAUL.md §C): which pages are prerendered (static + ISR, cached at the edge) and how middleware.ts
// routes a request to them. Pure (no Node or Next imports): middleware, tests and the build check share it.
//
// A static page is the signed-out variant: under `dynamic = "force-static"` cookies() and headers() read as empty, so
// getMe() answers "signed out" (demo mode: the demo user, the same for everyone). Signed-in visitors must keep their own
// variant (plan buttons, exact curves), so middleware rewrites them to a dynamic twin under SIGNED_IN_PREFIX that
// re-exports the same page with `dynamic = "force-dynamic"`. `/` has no twin: signed-in (and demo) visitors get Best bets.

/** Every page that must be prerendered. scripts/perf/static-routes.test checks this against prerender-manifest.json. */
export const STATIC_PAGES: readonly string[] = [
  "/", "/pricing", "/about", "/results", "/results/all",
  "/terms", "/privacy", "/refunds", "/disclaimer", "/contact",
];

/** Static pages a member gets inside their own header, tabs and footer (and, for the first four, with their own content): signed-in requests go to `${SIGNED_IN_PREFIX}${path}` (app/signed-in/*). */
export const TWINNED: readonly string[] = [
  "/pricing", "/about", "/results", "/results/all",
  // The words are the same for everyone, but the page around them is not (Jan 1): a member who opened Refunds or Contact directly (from
  // an email, a bookmark, a refresh) got the signed-out copy, with "Log in · Sign up" in the header and the sales bar at the bottom,
  // until the browser learned who they were; the footer kept the signed-out links for good.
  "/terms", "/privacy", "/refunds", "/disclaimer", "/contact",
];
export const SIGNED_IN_PREFIX = "/signed-in";
/** Pages that are the same for every signed-out visitor who opens them plain: those get `${SIGNED_OUT_PREFIX}${path}` (app/signed-out/*), ready-made.
 *  Sign up took 1.7 s and Check 1.4 s when no server was awake (Dec 23). With ?next=, an error or a bet (?m=) the page shows it, and signed in it differs,
 *  so those still render per request. */
export const SIGNED_OUT_TWINS: readonly string[] = ["/signup", "/login", "/check", "/check/combo"];
export const SIGNED_OUT_PREFIX = "/signed-out";
/** UI v2 routes (docs/design/ui-v2/README.md): Best bets is `/` (this internal page, served by the rewrite below); /bets is My bets. */
export const BEST_BETS_PATH = `${SIGNED_IN_PREFIX}/best`;

/** Seconds a static page may be served before a background regeneration; ops/upload.py also revalidates on each scan. */
export const STATIC_REVALIDATE_S = 300;

/** The landing's own, shorter window. It is never dropped on a scan (NEVER_DROPPED), only replaced, so this is how soon a visit starts the next one. */
export const LANDING_REVALIDATE_S = 60;
/** Pages a new scan does not drop. Dropping makes the next visitor wait for the rebuild, and the landing's needs every Kalshi bet: 16.6 s and 14.9 s
 *  on Dec 23, when a scan met a deploy and the servers had nothing loaded. Left alone, a visitor gets the page there is and the new one is made
 *  behind it; ops/upload.py's own visit after each scan starts that. */
export const NEVER_DROPPED: readonly string[] = ["/"];

/** Campaign tags: a bare `/` plus these is still the landing (also lib/auth/public-paths.ts TRACKING). */
const TRACKING = /^(utm_.*|fbclid|gclid|ref|deleted)$/;
/** A query with a product key (anything but campaign tags): a Best bets link. Used for `/` and for old /bets?… links. */
export const hasProductQuery = (search: URLSearchParams) => [...search.keys()].some((k) => !TRACKING.test(k));

export interface RouteCtx {
  path: string;
  search: URLSearchParams;
  demo: boolean;          // DEMO_MODE: no signed-out state, everyone is the demo user
  auth: boolean;          // accounts configured (Supabase URL + anon key)
  signedIn: boolean;      // the session middleware just checked
}

export interface RouteDecision {
  /** Internal path to serve instead (URL in the browser unchanged), or null. */
  rewrite: string | null;
  /** The response is a prerendered page: no per-request nonce exists, so it gets STATIC_CSP. */
  prerendered: boolean;
}

/** Where a request for a page goes. Paths not in STATIC_PAGES pass through untouched (dynamic, nonce CSP). */
export function routeFor({ path, search, demo, auth, signedIn }: RouteCtx): RouteDecision {
  if (path === "/") {
    // Signed in, or demo: Best bets. Accounts off (no wall): a product query (?t=…) is the Free Best bets, as before.
    const product = hasProductQuery(search);
    if (demo || signedIn || (!auth && product)) return { rewrite: BEST_BETS_PATH, prerendered: false };
    return { rewrite: null, prerendered: true };
  }
  if (auth && !demo && !signedIn && SIGNED_OUT_TWINS.includes(path) && !hasProductQuery(search)) return { rewrite: SIGNED_OUT_PREFIX + path, prerendered: true };
  if (!STATIC_PAGES.includes(path)) return { rewrite: null, prerendered: false };
  if (signedIn && !demo && TWINNED.includes(path)) return { rewrite: SIGNED_IN_PREFIX + path, prerendered: false };
  return { rewrite: null, prerendered: true };
}

/** The twins are reached only through routeFor's rewrite; a direct request is a 404 (no second copy of the page). */
export const isTwinPath = (path: string) => [SIGNED_IN_PREFIX, SIGNED_OUT_PREFIX].some((p) => path === p || path.startsWith(p + "/"));
