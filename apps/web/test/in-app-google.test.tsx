// @vitest-environment jsdom
// A link tapped inside TikTok or Instagram opens in that app's own browser, where Google refuses to sign anyone in. "Continue with Google"
// ended on a Google error page (Dec 25). Sign up and Log in now say so there, and keep the button everywhere else.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ComponentType } from "react";
import { inAppBrowser } from "@/lib/auth/in-app";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));

const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const ANDROID_WV = "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.134 Mobile Safari/537.36";
const UA = {
  tiktokIos: `${IOS} Mobile/15E148 musical_ly_34.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US isDarkMode/1 WKWebView/1 BytedanceWebview/d8a21c6`,
  tiktokAndroid: `${ANDROID_WV} musical_ly_2023405040 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/34.5.4 ByteLocale/en Region/US BytedanceWebview/d8a21c6`,
  instagramIos: `${IOS} Mobile/21F90 Instagram 338.0.2.30.67 (iPhone14,5; iOS 17_5_1; en_US; en; scale=3.00; 1170x2532; 611111111)`,
  instagramAndroid: `${ANDROID_WV} Instagram 338.0.0.47.90 Android (34/14; 480dpi; 1080x2340; samsung; SM-S918B; dm3q; qcom; en_US; 611111111)`,
  facebookIos: `${IOS} Mobile/21F90 [FBAN/FBIOS;FBAV/470.0.0.38.109;FBBV/611111111;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/17.5.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5;FBRV/0]`,
  facebookAndroid: `${ANDROID_WV} [FB_IAB/FB4A;FBAV/470.0.0.44.88;]`,
  threadsIos: `${IOS} Mobile/21F90 Barcelona 338.0.0.26.71 (iPhone14,5; iOS 17_5_1; en_US; en; scale=3.00; 1170x2532; 611111111)`,
  snapchatIos: `${IOS} Version/17.5 Mobile/15E148 Snapchat/12.92.0.46 (like Safari/8618.2.12.11.6, panda)`,
  linkedinIos: `${IOS} Mobile/15E148 [LinkedInApp]/9.29.8445`,
  otherAndroidApp: ANDROID_WV,
  safari: `${IOS} Version/17.5 Mobile/15E148 Safari/604.1`,
  chromeIos: `${IOS} CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1`,
  firefoxIos: `${IOS} FxiOS/127.0 Mobile/15E148 Safari/605.1.15`,
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36",
  firefoxAndroid: "Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0",
  homeScreenIos: `${IOS} Mobile/15E148`,   // Kismet added to the home screen: no "Safari" in it, and not an app's browser (told apart by navigator.standalone)
  xIos: `${IOS} Mobile/15E148 Twitter for iPhone/10.40`,
  plainWebViewIos: `${IOS} Mobile/15E148`,
  ipadWebView: "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 SomeApp/3.1",
  ipodWebView: "Mozilla/5.0 (iPod touch; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  edgeIos: `${IOS} Version/17.0 EdgiOS/126.0.2592.56 Mobile/15E148 Safari/605.1.15`,
  duckIos: `${IOS} Version/17.5 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15`,
  googleAppIos: `${IOS} GSA/323.0.647062479 Mobile/15E148 Safari/604.1`,
  desktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  facebookPreview: "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  googlebot: "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
};

describe("inAppBrowser", () => {
  it.each([
    ["tiktokIos", "TikTok"], ["tiktokAndroid", "TikTok"], ["instagramIos", "Instagram"], ["instagramAndroid", "Instagram"],
    ["facebookIos", "Facebook"], ["facebookAndroid", "Facebook"], ["threadsIos", "Threads"], ["snapchatIos", "Snapchat"],
    ["linkedinIos", "LinkedIn"], ["otherAndroidApp", "this app"],
    ["xIos", "this app"], ["plainWebViewIos", "this app"], ["ipadWebView", "this app"], ["ipodWebView", "this app"],   // Jan 1: an iPhone app we cannot name
  ] as const)("%s → %s", (key, app) => expect(inAppBrowser(UA[key])).toBe(app));
  it.each(["safari", "chromeIos", "firefoxIos", "edgeIos", "duckIos", "googleAppIos", "chromeAndroid", "samsung", "firefoxAndroid", "desktop", "facebookPreview", "googlebot"] as const)(
    "%s is a real browser", (key) => expect(inAppBrowser(UA[key])).toBeNull());
  it("Kismet on the home screen is not an app's browser, though it names itself the same way", () => {
    expect(inAppBrowser(UA.homeScreenIos, true)).toBeNull();
    expect(inAppBrowser(UA.tiktokIos, true), "a named app is still named").toBe("TikTok");
  });
  it("nothing to read is a real browser", () => { expect(inAppBrowser("")).toBeNull(); expect(inAppBrowser(null)).toBeNull(); expect(inAppBrowser(undefined)).toBeNull(); });
});

describe("the form, with Google on", () => {
  let LoginForm: ComponentType<{ mode: "signup" | "login"; next: string }>;
  beforeAll(async () => {
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_AUTH", "1");
    vi.resetModules();
    ({ LoginForm } = await import("@/components/auth/LoginForm") as never);
  });
  const real = navigator.userAgent;
  const as = (ua: string) => Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
  afterEach(() => { cleanup(); as(real); });
  const google = () => screen.queryByRole("button", { name: "Continue with Google" });

  it.each(["signup", "login"] as const)("%s inside TikTok: the note instead of the Google button, and the email form still there", async (mode) => {
    as(UA.tiktokIos);
    await act(async () => { render(<LoginForm mode={mode} next="/" />); });
    const note = screen.getByTestId("in-app-note");
    expect(note.textContent).toContain("Google sign-in doesn't work inside TikTok.");
    expect(note.textContent).toContain("Use your email below, or open this page in your phone's browser.");
    expect(note.textContent).toContain("Tap the menu (three dots), then “Open in browser”.");
    expect(note.textContent).not.toMatch(/[⋯•…]/);   // no sign a stand-in font could draw tall
    expect(google()).toBeNull();
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByRole("button", { name: mode === "signup" ? "Create account" : "Log in" })).toBeTruthy();
  });

  it("an app we can't name reads 'this app'", async () => {
    as(UA.otherAndroidApp);
    await act(async () => { render(<LoginForm mode="signup" next="/" />); });
    expect(screen.getByTestId("in-app-note").textContent).toContain("Google sign-in doesn't work inside this app.");
  });

  it("'Try Google anyway' brings the button back, as a real form to Google's route", async () => {
    as(UA.instagramIos);
    await act(async () => { render(<LoginForm mode="signup" next="/pricing" />); });
    fireEvent.click(screen.getByRole("button", { name: "Try Google anyway" }));
    expect(screen.queryByTestId("in-app-note")).toBeNull();
    expect(google()!.closest("form")!.getAttribute("action")).toBe("/api/auth/google");
  });

  it.each(["safari", "chromeIos", "chromeAndroid", "homeScreenIos", "desktop"] as const)("%s: the Google button, no note", async (key) => {
    as(UA[key]);
    // a page on the home screen says so itself (navigator.standalone), which is how it is told from an app's browser
    Object.defineProperty(window.navigator, "standalone", { value: key === "homeScreenIos", configurable: true });
    await act(async () => { render(<LoginForm mode="signup" next="/" />); });
    expect(google()).toBeTruthy();
    expect(screen.queryByTestId("in-app-note")).toBeNull();
    Object.defineProperty(window.navigator, "standalone", { value: undefined, configurable: true });
  });
  it("an iPhone app we cannot name: the note instead of the Google button (Jan 1)", async () => {
    as(UA.xIos);
    await act(async () => { render(<LoginForm mode="signup" next="/" />); });
    expect(screen.getByTestId("in-app-note").textContent).toContain("Google sign-in doesn't work inside this app.");
    expect(google()).toBeNull();
    expect(screen.getByLabelText("Email")).toBeTruthy();
  });

  // "Check your email": inside the app the link opens in the phone's real browser, not back in the app; it signs them in there (Dec 26)
  const signUp = async (ua: string, tabName?: string) => {
    as(ua);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(Response.json({ ok: true, confirm: true }))));
    await act(async () => { render(<LoginForm mode="signup" next="/" />); });
    if (tabName) fireEvent.click(screen.getByRole("tab", { name: tabName }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.com" } });
    if (!tabName) fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "a long password 1" } });
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => { fireEvent.submit(screen.getByLabelText("Email").closest("form")!); });
    return (await screen.findByRole("status")).textContent ?? "";
  };
  it("inside TikTok, after Create account: the link opens in the phone's browser and signs them in there", async () => {
    const said = await signUp(UA.tiktokIos);
    expect(said).toContain("It opens in your phone's browser, not here, and signs you in there.");
    expect(said).not.toMatch(/this browser|any device/);
    vi.unstubAllGlobals();
  });
  it("inside TikTok, after asking for an email link: the same", async () => {
    const said = await signUp(UA.tiktokIos, "Email link");
    expect(said).toContain("It opens in your phone's browser, not here, and signs you in there.");
    expect(said).not.toMatch(/this browser|any device/);
    vi.unstubAllGlobals();
  });
  it("in Safari: open it on any device, never in this browser only", async () => {
    const confirm = await signUp(UA.safari);
    expect(confirm).toContain("on any device, and you're signed in there");
    cleanup();
    window.sessionStorage.clear();   // a second visitor: the tab does not remember the first one's wait for an email (lib/auth/email-wait.ts)
    const link = await signUp(UA.safari, "Email link");
    expect(link).toContain("Open it on any device.");
    expect(confirm + link).not.toContain("this browser");
    vi.unstubAllGlobals();
  });

  it("the page as the server makes it (the same for everyone) has the Google button: the note comes only once the scripts know the browser", () => {
    as(UA.tiktokIos);
    const html = renderToString(<LoginForm mode="signup" next="/" />);
    expect(html).toContain("Continue with Google");
    expect(html).not.toContain("in-app-note");
  });
});
