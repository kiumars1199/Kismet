// The half-filled sign-up or log-in form, kept across a reload of the tab (Dec 28, interruption review). A phone reloads a tab by itself
// after a look at another app, and a pull to refresh does the same: the typed address and the chosen tab ("Email link") were gone, on the
// one form every new visitor has to get through.
//  - sessionStorage: this tab only, gone when it closes. The address and the tab; never the password, and never the 18+ box (that is
//    theirs to tick each time).
//  - brought back only on a reload or Back/Forward of the page, for the same form, within 15 minutes. A fresh visit starts empty.
import { navigationKind } from "@/lib/auth/email-wait";

export const DRAFT_KEY = "kismet:auth-draft";
export const DRAFT_MS = 15 * 60_000;
export type AuthDraft = { email: string; tab: "password" | "link"; mode: string };

const storedMode = (): string | null => {
  try { return (JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "null") as { mode?: string } | null)?.mode ?? null; } catch { return null; }
};

export function keepDraft(d: AuthDraft | null, now = Date.now()): void {
  try {
    if (d && d.email.trim()) window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ email: d.email.slice(0, 320), tab: d.tab, mode: d.mode, at: now }));
    else if (d) {   // nothing typed: only the tab is worth keeping, and only when it isn't the one the form opens on
      if (d.tab === "link") window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ email: "", tab: d.tab, mode: d.mode, at: now }));
      // an untouched form drops only its own: Log in opened by mistake must not empty what was typed on Sign up (Back returns to it)
      else if (storedMode() === d.mode) window.sessionStorage.removeItem(DRAFT_KEY);
    } else window.sessionStorage.removeItem(DRAFT_KEY);
  } catch { /* storage off (private mode, blocked): the form just isn't kept */ }
}

export function recallDraft(mode: string, kind = navigationKind(), now = Date.now()): AuthDraft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<AuthDraft & { at: number }> | null;
    const sound = !!d && typeof d.email === "string" && d.email.length <= 320 && (d.tab === "password" || d.tab === "link")
      && typeof d.mode === "string" && typeof d.at === "number" && now >= d.at && now - d.at < DRAFT_MS;
    if (!sound || (kind !== "reload" && kind !== "back_forward")) { window.sessionStorage.removeItem(DRAFT_KEY); return null; }
    if (d!.mode !== mode) return null;   // the other form's: kept for it
    return { email: d!.email!, tab: d!.tab!, mode };
  } catch { return null; }
}

/** The address typed on the OTHER form, when this one was reached by a tap inside the site (Jan 2): "Already have an account? Log in"
 *  under Sign up opened an empty Log in, and the address had to be typed again, on a phone. Only the address follows, never the tab;
 *  same 15 minutes, same tab of the browser. A fresh load of the page still starts empty. Read before recallDraft, which clears. */
export function carriedEmail(mode: string, inSite: boolean, now = Date.now()): string {
  if (!inSite) return "";
  try {
    const d = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "null") as Partial<AuthDraft & { at: number }> | null;
    const sound = !!d && typeof d.email === "string" && d.email.length <= 320 && typeof d.mode === "string"
      && typeof d.at === "number" && now >= d.at && now - d.at < DRAFT_MS;
    return sound && d!.mode !== mode ? d!.email!.trim() : "";
  } catch { return ""; }
}
