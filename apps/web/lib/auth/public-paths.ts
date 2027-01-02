// T-276: what a signed-out visitor may reach. The app pages (APP_PAGES) need an account: they redirect to
// /signup?next=<page> (or /login for the OAuth consent pages), API routes answer 401 JSON. Pure (no Node or
// Next imports) so the middleware and tests share it. Extend the lists here, nowhere else.

/** Pages (and their sub-paths) a signed-out visitor sees. /m and /event render a teaser (no verdict) when signed out. */
export const PUBLIC_PAGES: readonly string[] = [
  "/", "/pricing", "/about", "/results", "/status",
  "/terms", "/privacy", "/refunds", "/disclaimer", "/contact",
  "/login", "/signup", "/reset-password", "/auth", "/maintenance",
  "/m", "/event",
  "/invite",   // F13: /invite/<code> remembers the code and goes to /signup
  "/j",        // T-adm1: /j/<slug> campaign link: counts the scan, remembers the link, goes to /signup
  "/check",                   // F1 bet checker: signed out gets the same 1 check a day as Free (counted per device)
  "/state",                   // F9: pick your state (cookie) without an account
];

/** Static and discovery files: search engines, OAuth discovery, share images, icons, manifest. */
export const PUBLIC_FILES: readonly string[] = [
  "/robots.txt", "/sitemap.xml", "/llms.txt", "/.well-known",
  "/favicon.ico", "/icon", "/icon.svg", "/apple-icon", "/apple-icon.png", "/opengraph-image", "/twitter-image", "/manifest.webmanifest", "/sw.js", "/icons",
  "/149e9513-01fa-4fb0-aad4-566afd725d1b",   // Vercel BotID challenge script + proxy (botid/next/config rewrites, Vercel only)
  "/_vercel",                                 // Vercel platform paths (analytics, insights) if ever enabled
];

/** API routes that work without a session: they need none, or check their own credential. */
export const PUBLIC_API: readonly string[] = [
  "/api/health",              // uptime check; details need CRON_SECRET
  "/api/meta",                // scan time and topics (extension popup)
  "/api/me",                  // "who am I": { user: null } signed out
  "/api/backtest",            // backtest.json summary: the same figures /results shows publicly (landing cards read it)
  "/api/auth",                // sign-in, sign-up, reset, Google, sign-out
  "/api/stripe/webhook",      // Stripe signature
  "/api/invite/ref",          // F13: a shared bet link carries the sharer's invite code; the visitor is signed out
  "/api/og/bet",              // F13 share image: Free-banded numbers, the same for everyone; link-preview crawlers are signed out
  "/api/unsubscribe",         // signed token from the email
  "/api/alerts/run",          // CRON_SECRET
  "/api/warm",                // CRON_SECRET
  "/api/settle/run",          // CRON_SECRET
  "/api/lifecycle/run",       // CRON_SECRET
  "/api/digest/run",          // CRON_SECRET (F12 morning digest)
  "/api/ext/token/refresh",   // extension bearer token
  "/api/ext/telemetry",       // extension, no user data
  "/api/trade/config",        // extension vault page: whether the paper ticket shows (false signed out)
  "/api/trade/nonce/verify",  // extension, consumes a signed nonce
  "/api/events/by-slug",      // extension (no cookies): the route itself needs a session or an extension token
  "/api/mcp",                 // MCP server: OAuth bearer tokens, checked by the route
  "/api/state",               // F9: same-origin POST of the visitor's US state, sets one cookie
  "/api/tz",                  // T-288: same-origin POST of the browser's time zone, sets one cookie, returns nothing
  "/api/check",               // F1: the route counts the daily check per account or per hashed IP itself
  "/api/push/subscribe",      // F10: GET is the public push key, the same for everyone; POST and DELETE need a session (the route checks)
  "/api/funnel",              // T-299: same-origin POST of a funnel step; signed-out steps count too
];

/** #33 (Nov 20): the app's own pages, which need an account. A signed-out request for one goes to sign-up; a path that
 *  is in no list here is no page at all, so it gets the 404 page instead of a sign-up wall for a page that doesn't
 *  exist. test/account-wall.test.ts reads app/ and fails if a page folder is in no list, so a new page can't go
 *  public by being forgotten here. */
export const APP_PAGES: readonly string[] = [
  "/bets", "/markets", "/watchlist", "/journal", "/tools", "/alerts", "/dashboards", "/settings",
  "/account", "/onboarding", "/combos", "/ext", "/live",
];

/** Signed-out visitors here go to /login (an existing account is expected), not /signup. */
export const LOGIN_FIRST: readonly string[] = ["/oauth"];

/** Pages that answer 404 to anyone who isn't an admin (requireAdmin), so they aren't redirected either. */
export const SELF_GUARDED: readonly string[] = ["/admin", "/e2e-mock"];

/** Campaign tags: with accounts off (no wall), a bare `/` plus these is still the landing (app/page.tsx). */
export const TRACKING = /^(utm_.*|fbclid|gclid|ref|deleted)$/;

export const under = (path: string, list: readonly string[]) =>
  list.some((p) => path === p || (p !== "/" && path.startsWith(p.endsWith("/") ? p : `${p}/`)));

/** "bet": a signed-out /?m=<id> (an old bet link) shows that bet, its teaser at /m/<id> with the sign-in prompt, not the sign-up wall (M7). */
export type Access = "public" | "api401" | "signup" | "login" | "bet";

/** Where an old /?m=<id>&side=<n> link goes signed out: the bet's own page. null when the link names no bet. */
export function betPageFor(search: URLSearchParams): string | null {
  const id = search.get("m")?.trim();
  if (!id || !/^[\w.:-]+$/.test(id)) return null;   // real ids are slugs or numbers; anything else takes the wall
  const keep = new URLSearchParams();
  const side = search.get("side");
  if (side === "0" || side === "1") keep.set("side", side);
  for (const [k, v] of search) if (k !== "deleted" && TRACKING.test(k)) keep.append(k, v);   // a shared link's ?ref= (invites) and campaign tags ride along
  const q = keep.toString();
  return `/m/${encodeURIComponent(id)}${q ? `?${q}` : ""}`;
}

/** What a signed-out request for `path` (with `search` params) gets. */
export function signedOutAccess(path: string, search: URLSearchParams = new URLSearchParams()): Access {
  // `/` is always the landing signed out (app/page.tsx), whatever campaign tags it carries; only a market deep link
  // (?m=, the drawer) goes to that bet's page (M7), where sign-up and log-in both bring them back to it.
  if (path === "/") return search.has("m") ? (betPageFor(search) ? "bet" : "signup") : "public";
  if (path.startsWith("/api/") || path === "/api") return under(path, PUBLIC_API) ? "public" : "api401";
  if (under(path, PUBLIC_PAGES) || under(path, PUBLIC_FILES) || under(path, SELF_GUARDED)) return "public";
  if (path.startsWith("/_next/")) return "public";
  if (under(path, LOGIN_FIRST)) return "login";
  // Back from checkout with no session in this browser (Dec 28): the payment page can come back in another browser than the one that
  // opened it (an app's built-in browser hands off to Safari). Only an account can reach checkout, so this is Log in, not "Create your
  // free account… Sign up free to save your settings" for someone who has just paid.
  if (path === "/account" && search.get("checkout") === "success") return "login";
  if (under(path, APP_PAGES)) return "signup";
  return "public";   // #33: no such page; Next answers with the 404 page (app/[...missing], app/not-found.tsx)
}

/** The link to the account page from a page anyone can read (Contact, Refunds, Terms, Privacy). Those pages are the same for everyone,
 *  so the link cannot know who taps it. Pointed straight at /account, a signed-out visitor who wanted to cancel a plan landed on
 *  "Create your free account" (Jan 1): only someone with an account has a plan to cancel. Log in passes a signed-in visitor straight
 *  through to the account page. */
export const ACCOUNT_VIA_LOGIN = "/login?next=%2Faccount";

