"use client";
// Account → Download my data. It was a plain link: when the file could not be made (the database had a bad moment), a phone saved the
// error itself as the "file", or the browser said only "Failed" (Dec 26). The button asks first and says what happened in words.
import { useState } from "react";
import { fetchEnds } from "@/lib/fetchEnds";

const HREF = "/api/account/export";
const FAILED = "Couldn't prepare your download. Try again.";

/** The file's name as the server gave it (Content-Disposition), else one with today's date. */
export const fileName = (disposition: string | null, today = new Date()): string =>
  /filename="([\w.-]+)"/.exec(disposition ?? "")?.[1] ?? `kismet-export-${today.toISOString().slice(0, 10)}.json`;

export function DownloadData() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download(e: React.MouseEvent<HTMLAnchorElement>) {
    if (busy) { e.preventDefault(); return; }
    if (typeof URL.createObjectURL !== "function") return;   // a browser that can't save from the page: the plain link, as before
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await fetchEnds(HREF, { cache: "no-store" }, 60_000);
      if (res.status === 401) { window.location.assign("/login?next=%2Faccount"); return; }
      if (!res.ok) { setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error || FAILED); return; }
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: fileName(res.headers.get("Content-Disposition")) });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setError(FAILED);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <a href={HREF} download onClick={download} aria-busy={busy}
        className="inline-flex min-h-11 w-fit items-center rounded-input border border-border bg-muted-bg px-4 text-sm font-medium hover:border-accent-border">
        {busy ? "Preparing your file…" : "Download (JSON file)"}
      </a>
      {error && <p role="alert" className="text-sm text-warning">{error}</p>}
    </>
  );
}
