import type { NextConfig } from "next";
import { withBotId } from "botid/next/config";
import { DEMO_MODE } from "./lib/config";
import { e2eMockOn } from "./lib/e2e-mock";

const e2eMock = e2eMockOn();
/** Vercel BotID only where its challenge proxy exists (docs/15); elsewhere checkBotId() passes through. */
const onVercel = !!process.env.VERCEL;

const config: NextConfig = {
  reactStrictMode: true,
  // Marc, Dec 22 ("disgustingly quick"): the browser keeps a page it just showed (60 s) or fetched ahead (the tabs, 3 min), so going
  // back to it is instant. Live prices still refresh on the cards, and a saved setting drops the kept pages (lib/pageCache.ts).
  experimental: { staleTimes: { dynamic: 60, static: 180 } },
  // T-70: Best bets moved from /flags to /. Old links, saved views and shares keep working (query is kept).
  // UI v2 (docs/design/ui-v2): the Kalshi page is gone; old links land on Best bets. Redirects run before middleware,
  // so a signed-out visitor gets the 308 too, not the account wall.
  redirects: async () => [
    { source: "/flags", destination: "/", permanent: true },
    { source: "/kalshi", destination: "/", permanent: true },
    // UI v2 routes (docs/design/ui-v2/README.md): My bets is /bets, Results is /results
    { source: "/journal", destination: "/bets", permanent: true },
    { source: "/track-record", destination: "/results", permanent: true },
    { source: "/track-record/:path*", destination: "/results/:path*", permanent: true },   // the full record (/track-record/all, PR 185)
    // what people type: the menu's own names, and the usual guesses (Dec 24: "This page doesn't exist"). Not permanent, so each can become a page.
    ...Object.entries({
      "/": ["today", "home"], "/combos": ["parlay", "parlays", "combo"], "/bets": ["my-bets"], "/watchlist": ["my-list"], "/markets": ["all-bets"],
      "/about": ["how-it-works", "help", "faq", "learn"], "/contact": ["support"], "/account": ["billing", "profile", "my-account"], "/login": ["sign-in", "signin", "log-in"], "/signup": ["sign-up", "register", "join"],
      // Dec 25: the page that sells had no guess at all (/plans, /prices, /upgrade said "This page doesn't exist"), nor did the checker under its menu name
      "/pricing": ["plans", "prices", "price", "upgrade"], "/check": ["check-a-bet"],
      // Dec 29: the rest of the menu's names ("Calculators", "Check a parlay"), one word for another ("dashboard", "history"), and the legal pages' usual addresses
      "/tools": ["calculators", "calculator", "odds-calculator", "parlay-calculator"], "/check/combo": ["check-a-parlay"], "/dashboards": ["dashboard"], "/alerts": ["notifications"], "/results": ["record", "history"],
      "/privacy": ["privacy-policy"], "/terms": ["terms-of-service", "tos"], "/refunds": ["refund", "refund-policy"],
    }).flatMap(([destination, names]) => names.map((n) => ({ source: `/${n}`, destination, permanent: false }))),
  ],
  poweredByHeader: false,
  // Metadata blocks the first flush for every user agent. Next streams it for browsers by default: <title>/<meta> arrive
  // in a hidden body <div> behind a pending Suspense boundary (B:0, revealed later by React's $RC/$RV script). On a phone
  // that reveal can run while React is still hydrating <main>, and hydration intermittently threw "Minified React error
  // #418 (HTML)" (about 0.7% of loads; docs/launch/review/hydr). Blocking metadata leaves no pending boundary: 4 hits in
  // 600 loads before, 0 in 600 after (same harness, same build otherwise).
  htmlLimitedBots: /.*/,
  // docs/15 § Headers. The CSP is per request (nonce) and set in middleware.ts.
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
    ],
  }],
  // One switch: the browser's demo flag is the server's (fail-safe rule in lib/config.ts), never set on its own.
  env: { NEXT_PUBLIC_DEMO_MODE: String(DEMO_MODE), NEXT_PUBLIC_BOTID: onVercel ? "1" : "" },
  // e2e only: the Stripe SDK can't take a base path, so its /v1 calls are routed to the in-app mock.
  ...(e2eMock ? { rewrites: async () => [{ source: "/v1/:path*", destination: "/e2e-mock/stripe/v1/:path*" }] } : {}),
};

export default onVercel ? withBotId(config) : config;
