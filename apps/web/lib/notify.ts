import { fetchEnds } from "@/lib/fetchEnds";

// Browser notifications (demo alerts, docs/10 demo deltas). Permission is requested only from a user
// action (settings toggle, enabling browser alerts on a rule), never on page load.
const KEY = "me:v1:browser_notify";

export type NotifyState = "unsupported" | "default" | "granted" | "denied";

export const notifyState = (): NotifyState =>
  typeof Notification === "undefined" ? "unsupported" : Notification.permission;

/** User switch in settings (default on); the browser permission is separate. */
export function browserAlertsOn(): boolean {
  try { return localStorage.getItem(KEY) !== "0"; } catch { return true; }
}
export function setBrowserAlerts(on: boolean) {
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* storage blocked */ }
}

/** Call from a click handler only. */
export async function askPermission(): Promise<NotifyState> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "default") await Notification.requestPermission();
  return Notification.permission;
}

export function showNotification(title: string, body: string, onClick?: () => void) {
  if (notifyState() !== "granted" || !browserAlertsOn()) return;
  try {
    const n = new Notification(title, { body, icon: "/favicon.ico" });
    if (onClick) n.onclick = () => { window.focus(); onClick(); n.close(); };
  } catch { /* some browsers only allow notifications from a service worker */ }
}

/** Does the server know this device under this account? It said "On for this device" to someone who had signed in to another account on the same
 *  phone: the browser was still subscribed, for the first one, and no alert ever came (Dec 29). No answer is not a no. */
export async function onThisAccount(endpoint: string): Promise<boolean> {
  try {
    const r = await fetchEnds("/api/push/subscribe", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint }) });
    return !(r.ok && ((await r.json()) as { on?: unknown }).on === false);
  } catch { return true; }
}

/** This device gets this account's phone alerts, so the server's own alert shows here and a second one from the open tab would be a double.
 *  Subscribed for another account, neither came: the tab kept quiet for an alert that went to nobody (Dec 29). */
export async function hasPhoneAlerts(): Promise<boolean> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration("/sw.js");
    const sub = notifyState() === "granted" ? await reg?.pushManager.getSubscription() : null;
    return !!sub && await onThisAccount(sub.endpoint);
  } catch { return false; }
}
