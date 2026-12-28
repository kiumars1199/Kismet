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
