"use client";
// Root-layout failure (audit, Dec 12): Next renders this INSTEAD of app/layout.tsx, so the footer and its disclaimer are gone with it.
// This page brings its own <html>, the dark theme and the disclaimer line (CLAUDE.md rule 5). No imports from the app: whatever broke
// the layout must not break this page too.
import { useEffect, useState } from "react";

const DISCLAIMER = "Market analytics, not financial advice. Based on past results. 18+.";
// The help line every other page's footer carries (components/shell/HelpLine.tsx). This page had the disclaimer and not the number
// (wording read, Jan 1). Written out, like the disclaimer: no import from the app. test/global-error-help-line.test.tsx keeps it in
// step with config/helpline.json.
const HELP_LABEL = "1-800-GAMBLER", HELP_TEL = "tel:+18004262537";

// A page's script file that is no longer on the server: every deploy replaces them, and a tab opened before it asks for the old one
// the first time it goes to a page it has not shown yet (Dec 25). The page's own file missing ends here, above every page; a part of a
// page ends in components/shell/PageError.tsx, which does the same. Kept in step by test/stale-build-reload.test.tsx; no import, as above.
const staleBuild = (e: { name?: unknown; message?: unknown } | null) =>
  /ChunkLoadError|Loading (?:CSS )?chunk \S+ failed|dynamically imported module|Importing a module script failed/i.test(`${String(e?.name ?? "")} ${String(e?.message ?? "")}`);
const RELOADED_KEY = "me:reloaded-for-build";
/** Once a minute, and only where it can be remembered: a reload that did not help must not loop. */
function mayReloadNow(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_KEY));
    if (Number.isFinite(last) && last > 0 && now - last < 60_000) return false;
    sessionStorage.setItem(RELOADED_KEY, String(now));
    return sessionStorage.getItem(RELOADED_KEY) === String(now);
  } catch { return false; }
}

/** Leaving looks the same: Safari cancels unfinished script files when a link is tapped. Wait, so the reload never beats the tapped page (Dec 25). */
let leftAt = 0;
if (typeof window !== "undefined") window.addEventListener("beforeunload", () => { leftAt = Date.now(); });
const reloadWaitMs = () => (Date.now() - leftAt < 10_000 ? 10_000 : 1_200);
// A file fails to load for another reason too: Safari stops a page's unfinished loads the moment the person taps something that leaves
// it. Reloading then would cancel where they were going. So the server is asked first: only a file it no longer has means a deploy.
async function reallyGone(error: unknown): Promise<boolean> {
  const e = error as { request?: unknown; message?: unknown } | null;
  const url = (typeof e?.request === "string" && e.request ? e.request : /https?:\/\/[^\s)]+/.exec(String(e?.message ?? ""))?.[0])
    || document.querySelector<HTMLScriptElement>('script[src*="/_next/static/chunks/"]')?.src;
  if (!url) return false;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 4_000);
  try {
    const res = await fetch(url, { method: "HEAD", cache: "no-store", signal: stop.signal });
    return res.status === 404 || res.status === 410;
  } catch { return false; } finally { clearTimeout(timer); }
}

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  // "Try again" could not help with a missing file: the failure is remembered. Reloading gets the new files, so it is done for the
  // visitor, once, when the server confirms the file is gone; not without a connection (the reload would swap this page for the browser's own).
  const stale = staleBuild(error);
  const [phase, setPhase] = useState<"checking" | "reloading" | "updated" | "cut">("checking");
  useEffect(() => {
    if (!stale) return;
    if (navigator.onLine === false) { setPhase("cut"); return; }
    let here = true, timer: ReturnType<typeof setTimeout> | undefined;
    void reallyGone(error).then((gone) => {
      if (!here) return;
      if (!gone) return setPhase("cut");
      if (!mayReloadNow()) return setPhase("updated");
      setPhase("reloading");
      timer = setTimeout(() => window.location.reload(), reloadWaitMs());
    });
    return () => { here = false; clearTimeout(timer); };
  }, [stale, error]);
  const updated = stale && phase === "updated", cut = stale && phase === "cut";
  const quiet = stale && phase === "checking", reloading = stale && phase === "reloading";
  return (
    <html lang="en">
      {/* This screen replaces the layout, so it has no title of its own: the tab and the Back list showed the bare address (Jan 2). */}
      <head><title>Something went wrong · Kismet</title></head>
      <body style={{ margin: 0, minHeight: "100vh", background: "#0B0D10", color: "#F2F4F7", fontFamily: "system-ui, -apple-system, sans-serif", display: "flex", flexDirection: "column" }}>
        <main style={{ flex: 1, maxWidth: 560, margin: "0 auto", padding: "64px 16px", display: "flex", flexDirection: "column", gap: 16 }}>
          {quiet ? null : reloading ? <p role="status" style={{ color: "#9AA4B2", margin: 0 }}>Getting the latest version…</p> : <>
          <h1 style={{ fontSize: 32, lineHeight: 1.1, margin: 0 }}>{updated ? "Kismet was just updated" : cut ? "This page didn't finish loading" : "Something went wrong on our side"}</h1>
          <p style={{ color: "#9AA4B2", margin: 0 }}>{updated ? "This page was open while we updated the site. Reload to get the new version." : cut ? "The connection dropped while it was loading. Reload to try again." : "Try again in a moment."}</p>
          {error.digest && <p style={{ color: "#9AA4B2", fontSize: 12, margin: 0 }}>Reference: <code>{error.digest}</code></p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" data-testid={stale ? "reload-for-update" : undefined} onClick={() => (!stale && navigator.onLine === false ? reset() : window.location.reload()) /* "Try again" too (Jan 1): reset() only drew the same failed layout again, a fresh load is the retry. Not without a connection: that would swap this page for the browser's own */} style={{ minHeight: 44, padding: "0 20px", borderRadius: 12, border: 0, background: "#8CCBFF", color: "#0B0D10", fontWeight: 600, fontSize: 15 }}>{stale ? "Reload" : "Try again"}</button>
            {/* a full reload on purpose: the client router is what may have failed */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ minHeight: 44, display: "inline-flex", alignItems: "center", padding: "0 20px", borderRadius: 12, border: "1px solid #2A313B", color: "#F2F4F7", textDecoration: "none", fontSize: 15 }}>Go to Today</a>
          </div>
          </>}
        </main>
        <footer style={{ borderTop: "1px solid #2A313B", padding: "16px", textAlign: "center", fontSize: 13, color: "#9AA4B2" }}>
          {DISCLAIMER}
          <p data-testid="crash-helpline" style={{ margin: "4px 0 0" }}>
            Gambling problem? Free, confidential help:{" "}
            <a href={HELP_TEL} style={{ display: "inline-flex", minHeight: 44, alignItems: "center", color: "#F2F4F7", fontWeight: 600 }}>Call or text {HELP_LABEL}</a>
          </p>
        </footer>
      </body>
    </html>
  );
}
