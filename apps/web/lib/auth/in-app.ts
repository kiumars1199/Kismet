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

/** The app whose built-in browser this is ("TikTok"), "this app" for an app's plain built-in browser we can't name, or null for a real
 *  browser. Safari, Chrome and the rest, and a page added to the home screen (`standalone`: navigator.standalone), are never matched. */
export function inAppBrowser(userAgent: string | null | undefined, standalone = false): string | null {
  const ua = userAgent ?? "";
  const app = APPS.find(([re]) => re.test(ua))?.[1];
  if (app) return app;
  // Android marks every embedded browser with "wv" inside the first brackets: "(Linux; Android 14; Pixel 8 Build/…; wv)"
  if (/\(Linux; Android [^)]*;\s*wv\)/i.test(ua)) return "this app";
  // iPhone and iPad (Jan 1): an app we could not name kept the Google button, and it ended on Google's error page all the same. Every
  // real browser there (Safari, Chrome, Firefox, Edge, the search apps) ends its name with "Safari/…"; an app's own built-in browser
  // does not, and that is the very thing Google refuses. A page on the home screen has no "Safari/" either, and is not an app's browser.
  if (!standalone && /\((?:iPhone|iPad|iPod(?: touch)?)[;)]/.test(ua) && /AppleWebKit\//.test(ua) && !/Safari\//.test(ua)) return "this app";
  return null;
}

/** What the sign-up and log-in forms say in place of the Google button. */
export const inAppGoogleLine = (app: string) => `Google sign-in doesn't work inside ${app}.`;
export const IN_APP_WAY_OUT = "Use your email below, or open this page in your phone's browser.";
/** How, on a screen with room for it (LoginForm hides it on a short one). In words: no "⋯" sign to look for. */
export const IN_APP_HOW = "Tap the menu (three dots), then “Open in browser”.";

/** "Check your email", inside such an app: the link in the email opens in the phone's real browser, not back here. It signs them in
 *  there (the emailed links work in any browser since Dec 26), so this only says where to look. */
export const IN_APP_LINK = "It opens in your phone's browser, not here, and signs you in there.";
