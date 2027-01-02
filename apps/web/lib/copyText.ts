"use client";
// Copying, and saying how it went. The clipboard is refused in some apps' own browsers: "Copy link" then did nothing and said nothing (Dec 29).
import { useEffect, useRef, useState } from "react";

/** The older way to copy, for where the clipboard is refused. Inside the open window if there is one: nothing outside it can be selected. */
function copyOldWay(text: string): boolean {
  const from = document.activeElement as HTMLElement | null;
  const box = document.createElement("textarea");
  box.value = text;
  box.readOnly = true;   // no keyboard on a phone
  box.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";   // 16px: an iPhone zooms in on anything smaller
  (from?.closest("dialog") ?? document.body).appendChild(box);
  try {
    box.focus({ preventScroll: true });
    box.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch { return false; } finally { box.remove(); from?.focus({ preventScroll: true }); }
}

/** true once `text` is on the clipboard. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return copyOldWay(text); }
}

/** The phone's own share window (`sheet`), else a copied link. Some apps' own browsers have the window and refuse to open it: "Share" on a bet then did
 *  nothing and said nothing (Jan 1), so the link is copied there. "shut": closed without sending, or already open: nothing to say. */
export async function shareOrCopy(data: { title: string; text?: string; url: string }, sheet: boolean): Promise<"shared" | "shut" | "copied" | "refused"> {
  if (sheet && typeof navigator.share === "function") {
    try { await navigator.share(data); return "shared"; } catch (e) {
      if (["AbortError", "InvalidStateError"].includes((e as Error).name)) return "shut";
    }
  }
  return (await copyText(data.url)) ? "copied" : "refused";
}

/** A copy button's own state: "copied" for two seconds; "refused" stays until the next try, with the link to hold and copy by hand. */
export function useCopy(): { state: "" | "copied" | "refused"; copy: (text: string) => Promise<void> } {
  const [state, setState] = useState<"" | "copied" | "refused">("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (text: string) => {
    clearTimeout(timer.current);
    if (!(await copyText(text))) return setState("refused");
    setState("copied");
    timer.current = setTimeout(() => setState(""), 2000);
  };
  return { state, copy };
}

export const COPY_REFUSED = "Couldn't copy it here. Hold the link to copy it.";
