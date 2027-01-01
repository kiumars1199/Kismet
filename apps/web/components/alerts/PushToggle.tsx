"use client";
// F10: "Alerts on this device" card (it was "Phone alerts", on a Mac too: Dec 23) on /alerts. One tap: ask the browser for permission, register /sw.js, subscribe to web push
// and save the subscription (POST /api/push/subscribe). The server key comes from GET /api/push/subscribe, so Q only
// sets VAPID_* on the server. iOS only allows web push for a site added to the Home Screen (iOS 16.4+): say so.
import { useCallback, useEffect, useRef, useState } from "react";
import { btn, btnPrimary, card } from "@/components/kit";
import { fetchEnds } from "@/lib/fetchEnds";
import { onThisAccount } from "@/lib/notify";
import { useNotifyChanged } from "@/lib/notifyChanged";
import { saidSignedOut } from "@/lib/signedOut";

type State = "checking" | "unsupported" | "ios-install" | "off-server" | "blocked" | "off" | "on" | "busy" | "error";

// Dec 23 (Marc's iPhone): newer Safari has no Share button on screen; it sits behind the menu button beside the address (≡ or •••).
const IOS_INTRO = "On iPhone, alerts only work from the Home Screen icon (iOS 16.4 or later):";
const IOS_STEPS = [
  "Tap Share. Don't see it? Tap ≡ or ••• next to the address first.",
  "Tap Add to Home Screen, then Add.",
  "Open Kismet from the new icon, log in and come back to Alerts.",
];

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** The server's public key; null = the site has none set. Throws when the request fails. */
async function serverKey(): Promise<string | null> {
  const k = await fetchEnds("/api/push/subscribe", { cache: "no-store" });
  if (!k.ok) throw new Error("key");
  return ((await k.json()) as { publicKey: string | null }).publicKey;
}

const DEFAULT_COPY = "Get your alerts here even when Kismet is closed.";
const TURN_ON = "Turn on alerts here";

export const STILL_ON = "Couldn't turn alerts off, so they're still on for this device. Check your connection and try again.";

// While checking on an iPhone in Safari, the Home Screen steps (the usual answer there) hold their space; opened from the Home Screen icon, the button does.
// Jan 1: the steps came a second later and pushed every alert switch down 60 px, under a finger already on its way.
const inSafari = "[@media(display-mode:standalone)]:hidden", fromIcon = "[@media_not_all_and_(display-mode:standalone)]:hidden";

/** `onTurnedOn`: this device was just added. `iphone`: the server saw an iPhone or iPad. */
export function PushToggle({ onTurnedOn, iphone = false }: { onTurnedOn?: () => void; iphone?: boolean }) {
  const [state, setState] = useState<State>("checking");
  const [stuck, setStuck] = useState(false);   // "Turn off" that didn't go through: it is still on
  const [hello, setHello] = useState<boolean | null>(null);   // the first alert after turning on: sent, not sent; null = not just turned on
  // Loaded with the card, not on the tap: iPhones only show the permission question right after a tap, so waiting for
  // the network first could lose it. It also says "not switched on yet" before anyone taps a button that can't work.
  const key = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    if (!canPush()) return setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
    if (Notification.permission === "denied") return setState("blocked");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub && Notification.permission === "granted" && await onThisAccount(sub.endpoint)) return setState("on");
    } catch { /* no worker yet: off */ }
    try {
      key.current = await serverKey();
      setState(key.current ? "off" : "off-server");
    } catch {
      setState("off");   // couldn't ask: the tap asks again
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  // "Allow them in your settings, then come back": someone who did still read that they were blocked, with no button, until a reload (Dec 29)
  useNotifyChanged(() => {
    if (!canPush() || !["blocked", "off", "on"].includes(state)) return;
    if ((Notification.permission === "denied") !== (state === "blocked")) void refresh();
  });

  const turnOn = async () => {
    setState("busy");
    try {
      const publicKey = key.current ?? await serverKey();
      if (!publicKey) return setState("off-server");
      if ((await Notification.requestPermission()) !== "granted") return setState(Notification.permission === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const res = await fetchEnds("/api/push/subscribe", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()),
      });
      if (!res.ok) { await sub.unsubscribe().catch(() => false); return setState(saidSignedOut(res) ? "off" : "error"); }
      setHello(((await res.json().catch(() => ({}))) as { hello?: boolean }).hello ?? null);
      setState("on");
      onTurnedOn?.();
    } catch {
      setState("error");
    }
  };

  const turnOff = async () => {
    setStuck(false);
    setState("busy");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetchEnds("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setStuck(true);   // with no connection it said "Couldn't change alerts" over a "Turn on" button, for alerts that were still on (Dec 29)
      setState("on");
    }
  };

  const note: Partial<Record<State, string>> = {
    unsupported: "This browser can't show alerts when Kismet is closed. Alerts still land in the bell here.",
    "ios-install": IOS_INTRO,
    "off-server": "Alerts on this device aren't switched on yet. Alerts still land in the bell.",
    blocked: "Notifications are blocked for Kismet. Allow them in your browser or phone settings, then come back.",
    error: "Couldn't change alerts on this device. Try again in a moment.",
  };

  return (
    <section data-testid="push-toggle" aria-labelledby="push-title" className={`${card} flex min-h-[5.5rem] flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between`}>
      <div className="max-w-xl">
        <h2 id="push-title" className="text-sm font-semibold">Alerts on this device</h2>
        {/* While checking, the "off" text and button (the usual result) hold their space invisibly, so the card is already
            its final height and nothing below it moves (T-wt2g note: 88 -> 146 px at 390). No button until scripts run. */}
        <p className="grid text-sm text-muted" aria-live="polite">
          <span className="[grid-area:1/1]">
            {state === "checking" ? "Checking this device…"
              : state === "on" ? (stuck ? STILL_ON : hello === true ? "On for this device. We just sent a first alert. Didn't see it? Allow notifications for this browser in your phone or computer settings."
                : hello === false ? "On for this device, but the first alert didn't go through. Turn it off, then on again."
                : "On for this device. Alerts with Notification turned on reach you here, even when Kismet is closed.")
              : note[state] ?? DEFAULT_COPY}
          </span>
          {state === "checking" && iphone && <span aria-hidden="true" className={`invisible [grid-area:1/1] ${inSafari}`}>{IOS_INTRO}</span>}
          {(state === "checking" || state === "off-server") && <span aria-hidden="true" className="invisible [grid-area:1/1]">{DEFAULT_COPY}</span>}
        </p>
        {(state === "ios-install" || (state === "checking" && iphone)) && (
          <ol aria-hidden={state === "checking" || undefined} className={`${state === "checking" ? `invisible ${inSafari} ` : ""}mt-1 list-decimal space-y-1 pl-5 text-sm text-muted`}>
            {IOS_STEPS.map((s) => <li key={s}>{s}</li>)}
          </ol>
        )}
      </div>
      {/* Checking, and the states with nothing to press (blocked, unsupported): the button's space stays reserved
          (invisible), so the card keeps the height it painted with and the presets below don't jump up (Gate 2: CLS 0.022 at 390).
          The iPhone steps fill that space themselves. */}
      {(state === "checking" || state === "blocked" || state === "unsupported") && <span aria-hidden="true" className={`${btnPrimary} ${state === "checking" && iphone ? fromIcon : ""} invisible`}>{TURN_ON}</span>}
      {(state === "off" || state === "error" || state === "busy" || state === "off-server") && (
        <button type="button" className={btnPrimary} disabled={state === "busy" || state === "off-server"} onClick={turnOn}>
          {state === "busy" ? "Working…" : TURN_ON}
        </button>
      )}
      {state === "on" && <button type="button" className={btn} onClick={turnOff}>Turn off</button>}
    </section>
  );
}
