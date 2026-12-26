// The Privacy page's cookie list (Dec 24): it named four cookies while the app set nine. This reads every cookie name the app's own
// code defines and fails when one has no line on the page, so the next new cookie can't ship undisclosed.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = path.join(dir, f);
  if (statSync(p).isDirectory()) return f === "node_modules" || f === "e2e-mock" || f.startsWith(".") ? [] : files(p);
  return /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
});

/** Cookie names the code defines: `SOMETHING_COOKIE = "name"`, `const COOKIE = "name"`, or a literal first argument of cookies.set("name", …). */
function cookieNames(): string[] {
  const found = new Set<string>();
  for (const f of [...files(path.join(ROOT, "lib")), ...files(path.join(ROOT, "app")), path.join(ROOT, "middleware.ts")]) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/\b[A-Z_]*COOKIE[A-Z_]*\s*=\s*"([a-z][a-z0-9_]*)"/g)) found.add(m[1]!);
    for (const m of src.matchAll(/cookies(?:\(\)\))?\.set\(\s*"([a-z][a-z0-9_]*)"/g)) found.add(m[1]!);
  }
  return [...found].sort();
}

/** The line on the page that covers each cookie: a phrase that must be in the Cookies section. */
const DISCLOSED: Record<string, string> = {
  tz: "a cookie with your time zone",
  me_terms: "carries your terms acceptance through sign-in",
  me_reveals: "counts how many details you&apos;ve opened today",
  me_reset: "a password-reset link was opened in this browser",
  me_topics: "a cookie with the topics you saved",
  me_deleted: "if you delete your account, a one-day cookie",
  me_ended: "if your sign-in ends (for example, you signed out on all devices)",
  us_state: "if you tell us your US state, a cookie with it",
  me_invite: "a friend&apos;s invite link",
  me_campaign: "one of our own links or QR codes",
  me_scan: "so one visit is not counted twice",
};

describe("the Privacy page lists every cookie the app sets", () => {
  const page = readFileSync(path.join(ROOT, "app/privacy/page.tsx"), "utf8");
  const section = page.slice(page.indexOf('id: "cookies"'), page.indexOf("local storage. Analytics run without cookies"));

  it("finds the cookies in the code", () => {
    expect(cookieNames()).toEqual(expect.arrayContaining(["tz", "me_terms", "me_topics", "me_reset"]));
  });
  it("every cookie has a line; a new cookie needs one here and on the page", () => {
    expect(cookieNames().filter((n) => !(n in DISCLOSED)), "cookies with no line on the Privacy page").toEqual([]);
  });
  it.each(Object.entries(DISCLOSED))("%s is described", (_name, phrase) => {
    expect(section).toContain(phrase);
  });
  it("still names the sign-in cookies and says there are no advertising cookies", () => {
    expect(section).toContain("sign-in session cookies");
    expect(page).toContain("We don&apos;t use advertising cookies.");
  });
});
