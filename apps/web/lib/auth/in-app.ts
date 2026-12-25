// A link tapped inside TikTok, Instagram and the like opens in that app's own built-in browser, not in Safari or Chrome. Google refuses
// to sign anyone in there ("Error 403: disallowed_useragent", its rule against embedded browsers), so "Continue with Google" ended on a
// Google error page: a dead end for exactly the visitors a campaign link (/j/…) brings in (Dec 25).
// This names the app from the browser's user agent, so the sign-up form can say so instead. Pure; the strings are the ones those apps
// send today (cross-checked with the open-source inapp-spy list, MIT). An app we don't know reads as a normal browser.

const APPS: [RegExp, string][] = [
  [/musical_ly|Bytedance/i, "TikTok"],
  [/\bInstagram/i, "Instagram"],
  [/\bBarcelona/i, "Threads"],
  [/\bFB[\w_]+\/|\bFB_IAB|\bFBAN|\bFBAV/i, "Facebook"],   // Messenger sends the same tokens
  [/Snapchat/i, "Snapchat"],
  [/LinkedInApp/i, "LinkedIn"],
];

/** The app whose built-in browser this is ("TikTok"), "this app" for an Android app's plain built-in browser we can't name, or null for
 *  a real browser. Safari, Chrome and the rest, and a page added to the home screen, are never matched. */
export function inAppBrowser(userAgent: string | null | undefined): string | null {
  const ua = userAgent ?? "";
  const app = APPS.find(([re]) => re.test(ua))?.[1];
  if (app) return app;
  // Android marks every embedded browser with "wv" inside the first brackets: "(Linux; Android 14; Pixel 8 Build/…; wv)"
  return /\(Linux; Android [^)]*;\s*wv\)/i.test(ua) ? "this app" : null;
}

/** What the sign-up and log-in forms say in place of the Google button. */
export const inAppGoogleLine = (app: string) => `Google sign-in doesn't work inside ${app}.`;
export const IN_APP_WAY_OUT = "Use your email below, or open this page in your phone's browser.";
/** How, on a screen with room for it. Plain words: the "⋯" sign came from a stand-in font on some machines and made its line twice as
 *  tall, which pushed "Create account" under the bottom bar on a small phone (CI, Dec 25). */
export const IN_APP_HOW = "Tap the menu (three dots), then “Open in browser”.";

/** "Check your email", inside such an app: the link in the email opens in the phone's real browser, not back here, so "open it in this
 *  browser" could not be done. These say what happens there instead (the Log in page it lands on says the same). */
export const IN_APP_CONFIRM = "It opens in your phone's browser, not here. Your email is confirmed there: log in with your password.";
export const IN_APP_LINK = "It opens in your phone's browser, not here, and can't sign you in there. If that happens, tap “Email link” on that page to get a new one.";
