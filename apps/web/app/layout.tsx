import type { Metadata, Viewport } from "next";
import { AvailabilityProvider } from "@/components/venues/VenueAvailability";
import { requestAvailability } from "@/lib/venues/state-server";
import localFont from "next/font/local";
import { Header } from "@/components/shell/Header";
import { Footer } from "@/components/shell/Footer";
import { MobileNav } from "@/components/shell/MobileNav";
import { EARLY_ACCOUNT } from "@/lib/earlyAccount";
import { EARLY_TAPS } from "@/lib/earlyTaps";
import { EarlyTaps } from "@/components/shell/EarlyTaps";
import { OpenAtTop } from "@/components/shell/OpenAtTop";
import { OfflineTap } from "@/components/shell/OfflineTap";
import { LazyHosts } from "@/components/shell/LazyHosts";
import { SITE_DESCRIPTION, siteUrl } from "@/lib/site";
import { getSettings } from "@/lib/settings";
import { hasSessionCookie, requestClock, scriptNonce } from "@/lib/zone-server";
import { authEnabled, getMe } from "@/lib/auth/server";
import { isAdminEmail } from "@/lib/admin/core";
import { navFeatures } from "@/lib/beta";
import { DEMO_MODE } from "@/lib/config";
import type { HeaderHint } from "@/lib/me";
import { unstable_rethrow } from "next/navigation";
import { ClockProvider } from "@/components/clock";
import { HelpLine } from "@/components/shell/HelpLine";
import { PageError } from "@/components/shell/PageError";
import dynamic from "next/dynamic";
import { isPaused, planRenews } from "@/lib/account/pause";
import "./globals.css";

const PauseScreen = dynamic(() => import("@/components/account/PauseScreen").then((m) => m.PauseScreen));   // only while paused

// Dec 26: both files hold only the weights the site uses (Inter 400-800, Inter Tight 600-800; fontTools instancer): 67 KB, was 93 KB. A lighter or
// heavier weight than these draws as the nearest one.
const inter = localFont({ src: "./_fonts/Inter-latin.woff2", weight: "400 800", variable: "--font-inter", display: "swap" });
// UI v2 (docs/design/ui-v2 § Type): Inter for body, Inter Tight 600–800 for headings and big numbers. self-hosted latin woff2 via next/font/local
// (the CI build failed fetching Google Fonts; the CSP allows no third-party styles anyway).
const interTight = localFont({ src: "./_fonts/InterTight-latin.woff2", weight: "600 800", variable: "--font-inter-tight", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  openGraph: { siteName: "Kismet", type: "website", images: [{ url: "/opengraph-image", width: 1200, height: 630 }] },   // fallback; app/opengraph-image.tsx and twitter-image.tsx (and /m/[id]) win
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
  title: { default: "Kismet", template: "%s · Kismet" },
  // the line under the link in a search result or a shared link, for every page without its own (Log in, a missing page): what Kismet
  // does in a bettor's words (it said "Prediction-market analytics: which contracts are priced below how often bets like them have won")
  description: SITE_DESCRIPTION,
};

export const viewport: Viewport = { themeColor: "#0A0D12" };
// T-295: no `dynamic` here. requestClock() reads cookies() and headers(), so every route renders per request (fresh
// CSP nonce, middleware.ts) unless its page opts into `dynamic = "force-static"` (lib/static-routes.ts): there those
// read as empty, the zone is unknown (clock times show after mount) and the page is prerendered + revalidated.

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [settings, clock, session, nonce] = await Promise.all([getSettings(), requestClock(), hasSessionCookie(), scriptNonce()]);   // banner (T-142, cached 60 s); the visitor's zone (T-288)
  // T-295: accounts on and no session cookie (every prerendered page): the header renders signed out from the first
  // paint, so the landing never ships search and alerts code it would hide once /api/me answers.
  const signedOut = authEnabled() && !session;
  // Nov 21: demo mode too (getMe answers from config there), so Combos/Kalshi don't pop into the header after /api/me
  const hint = (authEnabled() && session) || DEMO_MODE ? await headerHint() : null;
  const paused = (authEnabled() && session) ? await pausedOf() : null;   // F8: getMe() is cached, no second read
  const avail = await requestAvailability();   // F9: the visitor's chosen state
  const now = Date.now();   // one clock for the server render and the hydration render (components/clock.tsx)
  const banner = settings.banner_on && settings.banner_text ? settings.banner_text : null;
  return (
    <html lang="en" className={`${inter.variable} ${interTight.variable}`}>
      {/* F10: Next streams a metadata manifest link into <body>, where Chrome ignores it, so the page is never installable.
          This copy in <head> is the one Chrome reads, and the only one: the manifest is a plain route
          (app/manifest.webmanifest/route.ts), not a metadata file, so Next adds none (e2e/manifest-link.spec.ts). */}
      <head><link rel="manifest" href="/manifest.webmanifest" /></head>
      {/* data-tier: the plan the server already knows (signed out = free), so CSS can size things for it from the first paint: Free's cards
            don't reserve the "I placed this" slot and then drop it once /api/me answers (CLS). Unknown (a failed read): no attribute. */}
      <body data-tier={signedOut ? "free" : hint?.tier} data-session={signedOut ? "out" : "in"} className="flex min-h-dvh flex-col bg-background text-text">
        {/* keeps a tap made before the page's code is here (components/shell/EarlyTaps.tsx); a browser hides the nonce from the code, hence the suppress */}
        <script nonce={nonce} suppressHydrationWarning>{EARLY_TAPS}</script>
        {authEnabled() && session && !paused && <script nonce={nonce} suppressHydrationWarning>{EARLY_ACCOUNT}</script>}
        <ClockProvider zone={clock.zone} saved={clock.saved} now={now}>
        <AvailabilityProvider value={avail}>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-input focus:bg-accent focus:px-3 focus:py-2 focus:text-on-accent">
          Skip to content
        </a>
        {banner && (
          <div role="status" data-testid="site-banner" className="border-b border-accent-border bg-accent-bg px-4 py-2.5 text-center text-sm text-accent-soft md:px-8">
            {banner}
          </div>
        )}
        {paused ? (
          <>
            <main id="main" className="flex-1 px-4 py-10 min-[380px]:px-5 md:px-8"><PauseScreen {...paused} help={<HelpLine className="text-sm text-muted" />} /></main>
            <Footer signedOut={signedOut} />
          </>
        ) : (
          <>
            <Header signedOutHint={signedOut} hint={hint} />
            <main id="main" className="flex-1 px-4 pb-6 pt-4 min-[380px]:px-5 [@media(max-height:700px)]:pt-2 md:px-8 md:pt-6">{/* a short phone screen (360x640): the first view needs the room */}
              <PageError>{children}</PageError>
            </main>
            <Footer signedOut={signedOut} />
            <MobileNav signedOutHint={signedOut} hint={hint} />
            <LazyHosts />
          </>
        )}
        </AvailabilityProvider>
        </ClockProvider>
        <EarlyTaps />
        <OpenAtTop />
        <OfflineTap />
      </body>
    </html>
  );
}

/** Demo mode counts as signed in (accounts off: /api/me says auth=false, the app view). #17/#73 (Nov 20): with a session cookie, the header renders signed in from the first HTML (Account, Admin for admins,
 *  Combos/Kalshi when they show), the same on every page, instead of filling in when /api/me answers. getMe() is
 *  cache()d, so a page that reads it too doesn't check the session twice. A failed read falls back to /api/me. */
async function headerHint(): Promise<HeaderHint | null> {
  try {
    const me = await getMe();
    return { signedIn: DEMO_MODE || !!me.user, admin: isAdminEmail(me.user, process.env.ADMIN_EMAILS, DEMO_MODE), nav: navFeatures(me), tier: me.tier };
  } catch (e) {
    unstable_rethrow(e);
    return null;
  }
}

/** F8: an active self-pause (its end, and whether there is a plan to manage), else null. A failed read shows the page (data routes check again). */
async function pausedOf(): Promise<{ until: string; billing: boolean; renews: boolean } | null> {
  try {
    const me = await getMe();
    return isPaused(me.paused_until) ? { until: me.paused_until!, billing: !!me.status, renews: planRenews(me) } : null;
  } catch (e) {
    unstable_rethrow(e);
    return null;
  }
}
