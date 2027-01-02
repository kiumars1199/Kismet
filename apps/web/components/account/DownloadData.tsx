"use client";
// Account → Download my data. It was a plain link: when the file could not be made (the database had a bad moment), a phone saved the
// error itself as the "file", or the browser said only "Failed" (Dec 26). The button asks first and says what happened in words.
import { fileDay, saveFile } from "@/lib/saveFile";
import { useState } from "react";
import { loginAfterEnd } from "@/lib/signedOut";
import { fetchEnds } from "@/lib/fetchEnds";

const HREF = "/api/account/export";
const FAILED = "Couldn't prepare your download. Try again.";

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
      if (res.status === 401) { window.location.assign(loginAfterEnd()); return; }
      if (!res.ok) { setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error || FAILED); return; }
      saveFile(await res.blob(), `kismet-export-${fileDay()}.json`);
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
