// Session refresh (docs/08, docs/15 § Auth) and the account wall (T-276): signed out, only lib/auth/public-paths.ts
// is reachable; other pages redirect to /signup?next=<page>, other API routes answer 401.
// Refuses AI crawlers always (docs/15); the session part does nothing in demo mode or before Supabase is configured.
import { e2eMockOn, secureCookies } from "@/lib/e2e-mock";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isAdminEmail, mfaRequired } from "@/lib/admin/core";
import { maintenanceOn } from "@/lib/maintenance";
import { agentAllowed } from "@/lib/bots";
import { TOPICS_COOKIE, defaultTopicsHref, parseTopicsCookie } from "@/lib/filters/default-topics";
import { isAppToken } from "@/lib/auth/app-token";
import { DEMO_MODE } from "@/lib/config";
import { betPageFor, signedOutAccess } from "@/lib/auth/public-paths";
import { DELETED_COOKIE, ENDED_COOKIE } from "@/lib/auth/ended-cookie";
import { authDown, holdsSession } from "@/lib/auth/service-down";
import { fetchThatEnds } from "@/lib/auth/fetch-ends";
import { hasProductQuery, isTwinPath, routeFor } from "@/lib/static-routes";
import { lowerCased, sideWithoutSentenceEnd, withoutSentenceEnd } from "@/lib/typed-address";
import { keep, recall, sessionKey } from "@/lib/auth/who-memo";

const COOKIE_OPTIONS = { httpOnly: true, secure: secureCookies(), sameSite: "lax" as const, path: "/" };   // production: always (lib/e2e-mock.ts)
// Reachable during maintenance (T-142): sign-in (so an admin can always get back in), session, uptime check.
const MAINTENANCE_OPEN = ["/login", "/reset-password", "/auth", "/api/auth", "/api/me", "/api/health", "/maintenance"];
const under = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(p + "/"));
const hidden = () => Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });


/** docs/15 § Headers. Per-request nonce: Next stamps it on its own scripts (every dynamic page renders per request).
 *  'strict-dynamic' lets those scripts load chunks, Sentry, PostHog and BotID.
 *  `nonce` null (T-295): the policy for a prerendered page (lib/static-routes.ts). Its HTML is built once and served
 *  from the edge cache, so no per-request nonce can be in it: Next's inline bootstrap scripts need 'unsafe-inline', and
 *  without a nonce 'strict-dynamic' would block them, so script hosts are listed instead (Stripe, Vercel analytics,
 *  PostHog's asset host; chunks, Sentry and BotID load from 'self'). Prerendered pages hold no user data and reflect
 *  no request input; every other directive is the same. */
export function csp(nonce: string | null, dev = process.env.NODE_ENV !== "production") {
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "") ?? "";
  const posthog = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
  const scripts = nonce === null
    ? `'self' 'unsafe-inline' https://js.stripe.com https://va.vercel-scripts.com https://us-assets.i.posthog.com`
    : `'self' 'nonce-${nonce}' 'strict-dynamic' https://js.stripe.com https://va.vercel-scripts.com`;
  return [
    "default-src 'self'",
    `script-src ${scripts}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",   // React style={} attributes (charts, virtual rows)
    "img-src 'self' data: blob: https:",
    "font-src 'self'",
    `connect-src 'self' ${supabase} ${supabase.replace(/^https/, "wss")} ${posthog} https://*.posthog.com https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://api.stripe.com https://vitals.vercel-insights.com${dev ? " ws:" : ""}`.replace(/ +/g, " "),
    "worker-src 'self'",   // F10: /sw.js (script-src's strict-dynamic would otherwise ignore 'self' for workers)
    "frame-src https://js.stripe.com https://checkout.stripe.com",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; ");
}

export async function middleware(req: NextRequest) {
  // AI crawlers get nothing, demo mode included (robots.txt itself stays reachable: not matched below). Assistants
  // fetching for a person (ChatGPT-User, Claude-User, Perplexity-User) may read the public pages; any agent may reach
  // /api/mcp and OAuth discovery (lib/bots.ts agentAllowed).
  if (!agentAllowed(req.headers.get("user-agent"), req.nextUrl.pathname)) return new NextResponse("Automated access is not allowed.", { status: 403 });
  const path = req.nextUrl.pathname;
  if (isTwinPath(path)) return new NextResponse("Not found", { status: 404 });   // reached only through a rewrite (T-295)
  const ended = withoutSentenceEnd(path);   // "/m/6674492." from a chat: the link took the sentence's full stop with it (lib/typed-address.ts)
  if (ended) {
    const to = req.nextUrl.clone();
    to.pathname = ended;
    return NextResponse.redirect(to, 307);
  }
  const sided = sideWithoutSentenceEnd(path, req.nextUrl.searchParams);   // "/m/6674492?side=1.": the full stop is in the query
  if (sided) {
    const to = req.nextUrl.clone();
    to.search = `?${sided.toString()}`;
    return NextResponse.redirect(to, 307);
  }
  const typed = lowerCased(path);   // "/Pricing": a phone capitalises the first letter typed (lib/typed-address.ts)
  if (typed) {
    const to = req.nextUrl.clone();
    to.pathname = typed;
    return NextResponse.redirect(to, 307);
  }
  // UI v2: /bets is My bets. An old Best bets link (/bets?m=…, /bets?t=…, emails, push, bookmarks) carries its query: it goes to
  // Best bets at / with the same query. A bare /bets, or one with only campaign tags (/journal?utm_source=x → /bets?utm_source=x),
  // stays here (My bets).
  if (path === "/bets" && hasProductQuery(req.nextUrl.searchParams)) {
    const to = req.nextUrl.clone();
    to.pathname = "/";
    return NextResponse.redirect(to, 308);
  }
  const policy = csp(btoa(crypto.randomUUID()));
  // Next reads the nonce from the request's CSP header; the browser enforces the response's.
  const next = () => {
    const headers = new Headers(req.headers);
    headers.set("content-security-policy", policy);
    const r = NextResponse.next({ request: { headers } });
    r.headers.set("content-security-policy", policy);
    return r;
  };
  /** T-295: the answer for a page request once the session is known: a prerendered page (no nonce exists in its HTML),
   *  a rewrite (signed-in `/` → Best bets, a signed-in /pricing → its dynamic twin), or the request as is. */
  const page = (signedIn: boolean, res: NextResponse, auth: boolean) => {
    const d = routeFor({ path, search: req.nextUrl.searchParams, demo: DEMO_MODE, auth, signedIn });
    if (d.prerendered) {
      const fixed = csp(null);
      const headers = new Headers(req.headers);
      headers.set("content-security-policy", fixed);
      const to = req.nextUrl.clone();
      if (d.rewrite) to.pathname = d.rewrite;   // the plain /signup and /login: their ready-made twin
      const r = d.rewrite ? NextResponse.rewrite(to, { request: { headers } }) : NextResponse.next({ request: { headers } });
      r.headers.set("content-security-policy", fixed);
      for (const c of res.cookies.getAll()) r.cookies.set(c);
      return r;
    }
    if (!d.rewrite) return res;
    const headers = new Headers(req.headers);
    headers.set("content-security-policy", policy);
    const to = req.nextUrl.clone();
    to.pathname = d.rewrite;
    const r = NextResponse.rewrite(to, { request: { headers } });
    r.headers.set("content-security-policy", policy);
    for (const c of res.cookies.getAll()) r.cookies.set(c);
    return r;
  };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // /api/admin* for a non-admin: 404 before routing, whatever the method or path (the routes' requireAdmin()
  // stays the real guard). With no auth configured, or in demo mode, nobody is an admin.
  const adminApi = under(req.nextUrl.pathname, ["/api/admin"]);
  if (DEMO_MODE || !url || !anon) return adminApi ? hidden() : page(false, next(), false);

  const had = hadSession(req.cookies.getAll().map((c) => c.name));   // read now: the refresh below clears a session that has ended
  const sessionSent = sessionKey(req.cookies.getAll());   // read now too: the cookies as the browser sent them
  let renewed = false;
  let res = next();
  const supabase = createServerClient(url, anon, {
    cookieOptions: COOKIE_OPTIONS,
    global: { fetch: fetchThatEnds() },   // the check ends: an account service that never answered held every signed-in request (lib/auth/fetch-ends.ts)
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        renewed = true;   // the session's cookies changed on this request (a renewed token, or an ended session cleared)
        for (const { name, value } of list) req.cookies.set(name, value);
        res = next();
        for (const { name, value, options } of list) res.cookies.set(name, value, { ...options, ...COOKIE_OPTIONS });
      },
    },
  });
  // Verified for this session a moment ago: not asked again (lib/auth/who-memo.ts). One page load is about sixteen requests.
  type Got = Awaited<ReturnType<typeof supabase.auth.getUser>>;
  const before = recall<NonNullable<Got["data"]["user"]>>(sessionSent);
  let { data: got, error: unchecked }: { data: { user: Got["data"]["user"] }; error: Got["error"] } =
    before ? { data: { user: before }, error: null } : await supabase.auth.getUser();   // refreshes an expired access token; revoked session → null
  // The account service gave no answer (unreachable, or 5xx) to a browser that holds a session. That is not "signed out": it said so
  // anyway, so one bad moment there sent everyone who was signed in to Log in under "You were signed out", and marked their browser as
  // one whose session had ended (Dec 26). Asked once more; still no answer: nothing is concluded (accountWall's `unsure`).
  if (!got.user && had && authDown(unchecked)) ({ data: got, error: unchecked } = await supabase.auth.getUser());
  const unsure = !got.user && had && authDown(unchecked);
  if (unsure) console.error("[middleware] account service gave no answer", unchecked?.status, unchecked?.message);
  // T-280: an OAuth app's token in a cookie is signed out here (lib/auth/app-token.ts): those tokens are /api/mcp only.
  const session = got.user && !before ? (await supabase.auth.getSession()).data.session : null;   // remembered: it was not an app token then
  const data = got.user && isAppToken(session?.access_token) ? { user: null } : got;
  if (data.user && !before && !renewed) keep(sessionSent, data.user, session?.expires_at);

  const admin = isAdminEmail(data.user && { email: data.user.email, verified: !!data.user.email_confirmed_at }, process.env.ADMIN_EMAILS, DEMO_MODE) &&
    (!mfaRequired(process.env.ADMIN_REQUIRE_MFA) || (await supabase.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel === "aal2");   // RT3-06
  if (adminApi && !admin) return hidden();
  if (!under(path, MAINTENANCE_OPEN) && (await maintenanceOn(url))) {
    if (!admin) {
      if (path.startsWith("/api/")) {
        return Response.json({ error: "Kismet is down for maintenance. Try again shortly." }, { status: 503, headers: { "Retry-After": "300" } });
      }
      const headers = new Headers(req.headers);
      headers.set("content-security-policy", policy);
      const to = req.nextUrl.clone();
      to.pathname = "/maintenance";
      to.search = "";
      const r = NextResponse.rewrite(to, { request: { headers }, status: 503 });
      r.headers.set("content-security-policy", policy);
      r.headers.set("Retry-After", "300");
      return r;
    }
  }
  // With the app open, a request behind the page clears the ended session's cookie, and the next tap looked like a new visitor's: "Create your
  // free account" (Dec 26). So that a session ended here is remembered until someone signs in.
  // An account deleted here (app/api/account sets DELETED_COOKIE) has nothing left to log in to. A cookie of its own: a request still on its way
  // when the account went can answer last and set ENDED_COOKIE again (Dec 26), and would undo anything written to that one.
  const gone = req.cookies.has(DELETED_COOKIE);
  const known = !gone && (had || req.cookies.has(ENDED_COOKIE));
  if (!data.user && had && !gone && !unsure) res.cookies.set(ENDED_COOKIE, "1", { ...COOKIE_OPTIONS, maxAge: 30 * 86_400 });
  else if ((data.user || gone) && req.cookies.has(ENDED_COOKIE)) res.cookies.delete(ENDED_COOKIE);
  if (data.user && gone) res.cookies.delete(DELETED_COOKIE);
  if (!data.user && !unsure && req.cookies.has(TOPICS_COOKIE)) res.cookies.delete(TOPICS_COOKIE);   // F5: the topics hint belongs to a signed-in user
  if (!data.user) {
    const wall = accountWall(req, known, unsure);
    if (wall) {
      for (const c of res.cookies.getAll()) wall.cookies.set(c);   // keep any cookie the refresh just cleared
      return wall;
    }
  }
  // F5: a bare Best bets (or signed-in Home) opens on the user's topics: a real 307, decided from the me_topics cookie
  // (no database call here). The page then renders the filtered cards and the "Your topics" pill in its first HTML.
  if (data.user && req.method === "GET" && path === "/") {
    const { favorites, dismissed } = parseTopicsCookie(req.cookies.get(TOPICS_COOKIE)?.value, data.user.id);
    const q = defaultTopicsHref(req.nextUrl.search, favorites, dismissed);
    if (q) {
      const to = req.nextUrl.clone();
      to.pathname = "/";
      to.search = q;
      const r = NextResponse.redirect(to, 307);
      for (const c of res.cookies.getAll()) r.cookies.set(c);
      return r;
    }
  }
  return page(!!data.user, res, true);
}

/** This browser arrived with a sign-in session cookie (Supabase's `sb-<project>-auth-token`, whole or in numbered parts). When the session
 *  behind it has ended (signed out everywhere, a 4th device, a new password), the person has an account: they are sent to Log in, not to
 *  "Create your free account" (Dec 25). The sign-in-in-progress cookie (`…-code-verifier`) is not one: that visitor may have no account. */
export const hadSession = holdsSession;   // one rule, shared with /api/me (lib/auth/service-down.ts)

/** The signed-out answer for a request outside the public list (T-276), or null to let it through.
 *  `known`: this browser had a session that ended (hadSession(), or ENDED_COOKIE from an earlier request).
 *  `unsure`: the browser holds a session and the account service could not say whether it is good (authDown). Still nobody gets in, but
 *  nothing says "signed out": a request behind the page is told to try again, and a page opens Log in under "Sign-in isn't available
 *  right now" (reloading it once the service answers goes on to the page that was asked for). */
export function accountWall(req: NextRequest, known = false, unsure = false): NextResponse | null {
  const path = req.nextUrl.pathname;
  if (req.method === "OPTIONS") return null;   // CORS preflights carry no cookies
  // The e2e Stripe mock (next.config rewrite /v1/* → /e2e-mock/stripe, only where e2eMockOn() is true: lib/e2e-mock.ts): server-to-server, no cookies.
  if (e2eMockOn() && path.startsWith("/v1/")) return null;
  const access = signedOutAccess(path, req.nextUrl.searchParams);
  if (access === "public") return null;
  if (access === "api401" && unsure) {
    return NextResponse.json({ error: "Couldn't check your sign-in just now. Try again in a moment." }, { status: 503, headers: { "Cache-Control": "private, no-store", "Retry-After": "5" } });
  }
  if (access === "api401") {
    return NextResponse.json({ error: "Sign in to use this.", signin: "/login" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  }
  if (access === "bet") {   // M7: an old /?m=<id> link shows the bet (its teaser, with sign-up and log-in), not the sign-up wall
    return NextResponse.redirect(new URL(betPageFor(req.nextUrl.searchParams)!, req.nextUrl), 307);
  }
  const to = req.nextUrl.clone();
  to.pathname = access === "login" || known || unsure ? "/login" : "/signup";
  // ended=1: Log in says why they are there ("You were signed out"); without it the page they tapped just turned into a login form
  to.search = `?next=${encodeURIComponent(path + req.nextUrl.search)}${unsure ? "&error=unavailable" : known ? "&ended=1" : ""}`;
  // no-store: the answer depends on who is asking. Back replays a kept redirect without asking the server, so a wall met as a new visitor
  // was shown again after signing up and out: "Create your free account" for someone who has one (Dec 26).
  return NextResponse.redirect(to, { status: 307, headers: { "Cache-Control": "private, no-store" } });
}

export const config = {
  // pages and API routes; skip static assets, images, the Stripe webhook (raw body, no session) and e2e mock
  // api/revalidate: ops/upload.py (no cookies), checks its own secret (T-295)
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|opengraph-image|robots.txt|sitemap.xml|api/stripe/webhook|api/revalidate|e2e-mock).*)"],
};
