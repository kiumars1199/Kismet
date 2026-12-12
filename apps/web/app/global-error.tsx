"use client";
// Root-layout failure (audit, Dec 12): Next renders this INSTEAD of app/layout.tsx, so the footer and its disclaimer are gone with it.
// This page brings its own <html>, the dark theme and the disclaimer line (CLAUDE.md rule 5). No imports from the app: whatever broke
// the layout must not break this page too.
import { useEffect } from "react";

const DISCLAIMER = "Market analytics, not financial advice. Based on past results. 18+.";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", background: "#0B0D10", color: "#F2F4F7", fontFamily: "system-ui, -apple-system, sans-serif", display: "flex", flexDirection: "column" }}>
        <main style={{ flex: 1, maxWidth: 560, margin: "0 auto", padding: "64px 16px", display: "flex", flexDirection: "column", gap: 16 }}>
          <h1 style={{ fontSize: 32, lineHeight: 1.1, margin: 0 }}>Something went wrong on our side</h1>
          <p style={{ color: "#9AA4B2", margin: 0 }}>Try again in a moment.</p>
          {error.digest && <p style={{ color: "#9AA4B2", fontSize: 12, margin: 0 }}>Reference: <code>{error.digest}</code></p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={reset} style={{ minHeight: 44, padding: "0 20px", borderRadius: 12, border: 0, background: "#8CCBFF", color: "#0B0D10", fontWeight: 600, fontSize: 15 }}>Try again</button>
            {/* a full reload on purpose: the client router is what may have failed */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ minHeight: 44, display: "inline-flex", alignItems: "center", padding: "0 20px", borderRadius: 12, border: "1px solid #2A313B", color: "#F2F4F7", textDecoration: "none", fontSize: 15 }}>Go to Today</a>
          </div>
        </main>
        <footer style={{ borderTop: "1px solid #2A313B", padding: "16px", textAlign: "center", fontSize: 13, color: "#9AA4B2" }}>{DISCLAIMER}</footer>
      </body>
    </html>
  );
}
