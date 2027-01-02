// One browser, two tabs (Dec 27). A Pricing tab left open while its owner signed up in another tab kept its signed-out page: "Log in |
// Sign up" in the header and "Start trial" buttons that led to the sign-up page, which sends a signed-in person straight back to
// Pricing. Round and round with no checkout, until a manual reload. A tab only looked again after 10 minutes away (lib/online.ts).
//
// Each tab now notes, in this browser's localStorage, which account it loaded for. The browser tells the other tabs when that note
// changes (the "storage" event, which the writing tab itself never gets), and they ask the server who they are (meChanged in lib/me.ts;
// AuthBoot reloads the page when the answer is another account or plan). No polling: nothing is asked unless a tab really loaded with a
// different account. The note is "out", or "in:" and the first 8 characters of the account's id: enough to differ, not an identity.
export const TAB_ACCOUNT_KEY = "kismet:tab-account";

const noteFor = (userId: string | null | undefined) => (userId ? `in:${userId.slice(0, 8)}` : "out");

/** This tab loaded for this account (null: signed out). Written only when it differs, so tabs that agree stay silent. */
export function announceAccount(userId: string | null | undefined): void {
  try {
    const note = noteFor(userId);
    if (window.localStorage.getItem(TAB_ACCOUNT_KEY) !== note) window.localStorage.setItem(TAB_ACCOUNT_KEY, note);
  } catch { /* storage off: tabs fall back to the 10-minute look */ }
}

/** Calls `fn` when another tab of this browser loaded for a different account. If this tab is in the background, when it is next looked
 *  at. Returns the function that stops listening. */
export function onAccountElsewhere(fn: () => void): () => void {
  let due = false;
  const run = () => { if (document.visibilityState === "hidden") { due = true; return; } due = false; fn(); };
  const onStorage = (e: StorageEvent) => { if (e.key === TAB_ACCOUNT_KEY && e.newValue !== e.oldValue && e.newValue !== null) run(); };
  const onShow = () => { if (due && document.visibilityState !== "hidden") run(); };
  window.addEventListener("storage", onStorage);
  document.addEventListener("visibilitychange", onShow);
  return () => { window.removeEventListener("storage", onStorage); document.removeEventListener("visibilitychange", onShow); };
}

// Saved in one tab, missing in the other (Dec 29). A bet saved from a link opened in a new tab wasn't in My list when its owner went back to
// the tab that had My list open: that tab only read the account again after 10 minutes away. Each save the server took now leaves a new
// note (a time and a random number, nothing about what was saved), and the other tabs read the account again when they are looked at.
export const TAB_SAVED_KEY = "kismet:tab-saved";
let seen: string | null | undefined;   // the note this tab knows: its own last save, or another tab's it has read the account for
const savedNote = (): string | null => { try { return window.localStorage.getItem(TAB_SAVED_KEY); } catch { return null; } };

/** This tab saved something to the account. */
export function announceSave(): void {
  if (typeof window === "undefined") return;
  const known = savedNote() === (seen ?? null);   // another tab's save this one hasn't read yet stays to be read
  const note = `${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  try { window.localStorage.setItem(TAB_SAVED_KEY, note); } catch { return; /* storage off: the 10-minute look */ }
  if (known) seen = note;
}

/** Calls `fn` when another tab of this browser has saved something: at once in a tab on screen, else when it is next looked at. The note
 *  itself is read then, because a phone stops a tab in the background, which hears nothing. Returns the function that stops listening. */
export function onSavedElsewhere(fn: () => void): () => void {
  if (seen === undefined) seen = savedNote();   // the account is being read now, with everything saved so far
  const look = () => {
    if (document.visibilityState === "hidden") return;
    const now = savedNote();
    if (now === null || now === seen) return;
    seen = now;
    fn();
  };
  const onStorage = (e: StorageEvent) => { if (e.key === TAB_SAVED_KEY) look(); };
  window.addEventListener("storage", onStorage);
  document.addEventListener("visibilitychange", look);
  return () => { window.removeEventListener("storage", onStorage); document.removeEventListener("visibilitychange", look); };
}
