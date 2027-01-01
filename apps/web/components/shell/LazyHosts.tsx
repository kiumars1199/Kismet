"use client";
// Site-wide hosts that render nothing until the user acts or a fetch returns (drawer, shortcuts, trade ticket,
// combo tray, alert runner, account boot, display prefs). Loaded after hydration in their own chunks, so first paint and hydration don't pay for them (Lighthouse
// TBT/LCP, audit run 2 fail 6). AuthBoot and DisplayEffects only act in effects (after hydration) anyway.
import dynamic from "next/dynamic";

// These sit in the root layout, outside every page's own error screen, and a failed load of any one of them threw there: on a phone that
// dropped a single one of these eight requests, the whole page (a half-filled sign-up form included) was replaced by "This page didn't
// finish loading" (Jan 1). Each is asked for again, after 1 s and then 3 s, before that can happen. A load that still fails (the site
// was updated under an open page) goes on to that screen as before, which knows to reload.
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const again = <T,>(load: () => Promise<T>, waits: readonly number[] = [1_000, 3_000]): Promise<T> =>
  waits.reduce((p, ms) => p.catch(() => wait(ms).then(load)), load());

const DrawerHost = dynamic(() => again(() => import("@/components/market/DrawerGate")).then((m) => m.DrawerHost), { ssr: false });
const Shortcuts = dynamic(() => again(() => import("@/components/keyboard/Shortcuts")).then((m) => m.Shortcuts), { ssr: false });
const TicketHost = dynamic(() => again(() => import("@/components/shell/TicketGate")).then((m) => m.TicketHost), { ssr: false });
const TrayGate = dynamic(() => again(() => import("@/components/combo/TrayGate")).then((m) => m.TrayGate), { ssr: false });
const AlertGate = dynamic(() => again(() => import("@/components/alerts/AlertGate")).then((m) => m.AlertGate), { ssr: false });
const AuthBoot = dynamic(() => again(() => import("@/components/auth/AuthBoot")).then((m) => m.AuthBoot), { ssr: false });
const DisplayEffects = dynamic(() => again(() => import("@/components/settings/DisplayEffects")).then((m) => m.DisplayEffects), { ssr: false });
const KeptPages = dynamic(() => again(() => import("@/components/shell/KeptPages")).then((m) => m.KeptPages), { ssr: false });

// Signed in, the account's code first, ahead of the other hosts: My bets and My list show nothing until it is there, and on a slow phone it shared the
// line with a dozen others (Jan 1).
if (typeof window !== "undefined" && document.body?.dataset.session !== "out") void import("@/components/auth/AuthBoot").catch(() => {});
// A page reloaded with a bet open (?m=<id>): fetch the bet window's code along with the rest. It waited for the gate above to load and draw first,
// so the bet itself was asked for only after two more round trips (Dec 25).
if (typeof window !== "undefined" && !window.location.pathname.startsWith("/check") && new URLSearchParams(window.location.search).has("m"))
  void import("@/components/market/DrawerHost").catch(() => {});
// Signed in, the parlay tray's code too: its gate loads first, and the parlay saved in this browser is read only once the tray is there.
if (typeof window !== "undefined" && document.body?.dataset.session !== "out") void import("@/components/combo/ComboTray").catch(() => {});

export function LazyHosts() {
  return (
    <>
      <DrawerHost />
      <Shortcuts />
      <TicketHost />
      <TrayGate />
      <AlertGate />
      <AuthBoot />
      <DisplayEffects />
      <KeptPages />
    </>
  );
}
