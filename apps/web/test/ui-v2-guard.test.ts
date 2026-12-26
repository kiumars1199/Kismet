// Guard (Dec 2): a merge once dropped #188 (Welcome + onboarding) and #190 (Alerts) from ui-v2 without a single failing check. These
// assertions fail loudly if the shipped UI v2 pieces go missing again: the modules, what the screens import from them, the copy the
// mockups require, and the migrations they need.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as presets from "@/lib/alerts-presets";
import * as pref from "@/lib/payout-pref";

const web = path.resolve(import.meta.dirname, "..");
const read = (p: string) => readFileSync(path.join(web, p), "utf8");

describe("UI v2 pieces are present", () => {
  it("lib/alerts-presets.ts: the five toggles and the 5-a-day cap", () => {
    expect(presets.ALERTS_PER_DAY).toBe(5);
    expect(presets.PRESETS.map((p) => p.id)).toEqual(["top_pick", "price_moves", "closing_soon", "big_payout", "weekly"]);
    for (const k of ["presetOf", "presetRow"] as const) expect(typeof presets[k]).toBe("function");
  });
  it("lib/payout-pref.ts: the preference and the default range helper lane-ui reads", () => {
    expect(pref.PAYOUT_PREFS.map((p) => p.id)).toEqual(["safer", "mid", "big"]);
    for (const k of ["defaultPayoutRange", "useDefaultPayoutRange"] as const) expect(typeof pref[k]).toBe("function");
  });
  it("the screens import them", () => {
    expect(read("components/alerts/AlertsView.tsx")).toMatch(/from "@\/lib\/alerts-presets"/);
    expect(read("components/alerts/AlertRunner.tsx")).toMatch(/ALERTS_PER_DAY/);
    expect(read("lib/alerts-server.ts")).toMatch(/dailyCap/);
    expect(read("components/onboarding/Onboarding.tsx")).toMatch(/from "@\/lib\/payout-pref"/);
  });
  it("/about is the plain How it works explainer (Dec 7): one button to /signup, no sign-in form", () => {
    const about = read("app/about/page.tsx");
    expect(about).toContain("How it works");
    expect(about).toContain('href="/signup"');
    expect(about).not.toContain('action="/api/auth/google"');
  });
  it("the migrations they need are in supabase/migrations", () => {
    for (const m of ["20261202000000_alert_kind_weekly_results.sql", "20261202000100_profile_payout_pref.sql"])
      expect(existsSync(path.join(web, "../../supabase/migrations", m)), m).toBe(true);
  });
});
