// The one gate for every e2e-only escape hatch (the /e2e-mock Supabase/Stripe stand-ins, the /v1 rewrite and middleware
// passthrough, the x-e2e-device header, STRIPE_API_BASE, the rate limiter being off). No imports: safe in middleware
// (edge), next.config and client-free server code.
//
// On: E2E_MOCK=1 in a dev/test process (as before), or in a PRODUCTION BUILD (`next build && next start`, which the paid
// e2e now runs: no on-demand compile, no dev overlay) only when the run says so a second time with E2E_PROD_BUILD=1.
// Never on Vercel, whatever the variables say: a real deployment sets neither flag, and if one were ever set by mistake
// VERCEL / VERCEL_ENV (set by the platform) still keep every mock closed.
export function e2eMockOn(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.E2E_MOCK !== "1" || env.VERCEL || env.VERCEL_ENV) return false;
  return env.NODE_ENV !== "production" || env.E2E_PROD_BUILD === "1";
}

/** Whether the session cookies carry `Secure`: always in production. The one exception is the e2e production build, which is served on
 *  plain http://localhost: Chrome accepts a Secure cookie there and Safari's engine (WebKit) refuses it, so no signed-in step could be
 *  tested in WebKit at all (Dec 26: the email link ended on "/login?error=link", its sign-up cookie never stored). There the sign-in is
 *  the mock's anyway. Never on Vercel, by the gate above.
 *  `process.env.NODE_ENV` is written out here, not read through `env`: the build then puts the answer in the code. Read through an object, the
 *  middleware's edge runtime looks it up when it runs, and a runtime without it would have dropped Secure from live sign-ins. */
export function secureCookies(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.E2E_MOCK === "1" && env.E2E_PROD_BUILD === "1" && !env.VERCEL && !env.VERCEL_ENV) return false;
  return process.env.NODE_ENV === "production";
}
