"use client";
// Applies display prefs from the profile to <html> (T-34): data-theme (globals.css [data-theme="light"])
// and data-density (compact scales the rem base). Mounted once in app/layout.tsx.
import { useEffect } from "react";
import { useMe } from "@/lib/me";
import { getRepo } from "@/lib/repo";
import { zoneChosen, zoneToSave } from "@/lib/repo/homeZone";
import { useProfile, useStoreState } from "@/lib/repo/hooks";

export function DisplayEffects() {
  const { theme, density, timezone } = useProfile();
  const signedIn = !!useMe()?.user, ready = useStoreState() === "ready";
  useEffect(() => {   // accounts only, and only once the saved profile is here: before that it reads as the starting value
    if (!signedIn || !ready) return;
    const z = zoneToSave(timezone, Intl.DateTimeFormat().resolvedOptions().timeZone, zoneChosen());
    if (z) void getRepo().profile.patch({ timezone: z }).catch(() => {});   // not saved: the next page load tries again
  }, [signedIn, ready, timezone]);
  useEffect(() => {
    const html = document.documentElement;
    html.dataset.theme = theme;
    html.dataset.density = density;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#F5F8FB" : "#0A0D12");
  }, [theme, density]);
  return null;
}
