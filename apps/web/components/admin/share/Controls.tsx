"use client";
// T-adm1 /admin/share controls: Copy link, Share (Web Share API, else copy), New link, Archive. Display only: every
// change is checked again by /api/admin/campaigns (admin, same origin, rate limit, zod) and written to the audit log.
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import { NAME_MAX, SLUG_MAX, isCampaignSlug, slugify } from "@/lib/campaigns/core";
import { btnAccent, btnLine, field, label } from "./ice";

async function post(body: object): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch("/api/admin/campaigns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const data = (await res?.json().catch(() => null)) as { error?: string } | null;
  return res?.ok ? { ok: true } : { ok: false, error: data?.error ?? "Couldn't reach the server. Try again." };
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

const Icon = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

/** Copy link + Share. Share uses the phone's share sheet when there is one; otherwise it copies, and says so. */
export function ShareButtons({ url, name }: { url: string; name: string }) {
  const [note, setNote] = useState("");
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 2_500); return () => clearTimeout(t); }, [note]);

  const copy = async () => setNote((await copyText(url)) ? "Link copied" : "Couldn't copy. Press and hold the link to copy it.");
  const share = async () => {
    if (canShare) {
      try { await navigator.share({ title: "Kismet", text: "Today's best bets on Kismet. Free to join.", url }); return; }
      catch (e) { if ((e as Error).name === "AbortError") return; }   // closed the sheet: nothing to do
    }
    await copy();
  };
  return (
    <>
      <button type="button" onClick={copy} className={btnLine} data-testid="share-copy">
        <Icon d="M9 9h10v10H9zM5 15V5h10" />Copy link
      </button>
      <button type="button" onClick={share} className={`${btnLine} col-span-2 min-h-11 border-transparent text-accent`} data-testid="share-share" aria-label={`Share the ${name} link`}>
        <Icon d="M12 3v12M7 8l5-5 5 5M5 13v6h14v-6" />Share
      </button>
      <p role="status" aria-live="polite" className="col-span-2 min-h-5 text-center text-[13px] text-accent">{note}</p>
    </>
  );
}

/** "New" in the Campaign links header, and the form it opens. Opens by itself when there's no link yet. */
export function NewLink({ origin, startOpen = false }: { origin: string; startOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ids = { form: useId(), name: useId(), slug: useId(), hint: useId(), err: useId() };
  const shown = edited ? slug : slugify(name);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Give the link a name.");
    if (!isCampaignSlug(shown)) return setError(`The link can use lowercase letters, numbers and single hyphens, 2 to ${SLUG_MAX} characters.`);
    setBusy(true);
    setError("");
    const r = await post({ action: "create", name: name.trim(), slug: shown });
    setBusy(false);
    if (!r.ok) return setError(r.error!);
    setOpen(false); setName(""); setSlug(""); setEdited(false);
    router.push(`/admin/share?link=${encodeURIComponent(shown)}`);
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={ids.form}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-border bg-transparent px-3 text-[14px] font-bold text-accent hover:bg-surface-2">
        <Icon d="M12 5v14M5 12h14" />New
      </button>
      {open && (
        <form id={ids.form} onSubmit={submit} noValidate className="order-last flex w-full basis-full flex-col gap-3 rounded-[18px] border border-border bg-surface p-4" aria-label="New campaign link">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.name} className={label}>Name</label>
            <input id={ids.name} className={field} value={name} maxLength={NAME_MAX} autoComplete="off" placeholder="Purdue dorms"
              onChange={(e) => setName(e.target.value)} aria-invalid={!!error || undefined} aria-describedby={error ? ids.err : undefined} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.slug} className={label}>Link</label>
            <div className="flex items-center gap-1 rounded-[14px] border border-border bg-background pl-3 focus-within:border-accent">
              <span className="whitespace-nowrap text-[15px] text-faint" aria-hidden="true">/j/</span>
              <input id={ids.slug} className="min-h-11 w-full min-w-0 bg-transparent pr-3 text-[15px] text-text placeholder:text-faint focus:outline-none"
                value={shown} maxLength={SLUG_MAX} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="purdue" inputMode="url"
                onChange={(e) => { setEdited(true); setSlug(e.target.value.toLowerCase()); }} aria-describedby={ids.hint} />
            </div>
            <p id={ids.hint} className="text-[13px] text-faint">{origin.replace(/^https?:\/\//, "")}/j/{shown || "…"} · can&apos;t be changed later</p>
          </div>
          {error && <p id={ids.err} role="alert" className="text-[14px] text-negative">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={btnLine} onClick={() => { setOpen(false); setError(""); }}>Cancel</button>
            <button type="submit" className={btnAccent} disabled={busy}>{busy ? "Creating…" : "Create link"}</button>
          </div>
        </form>
      )}
    </>
  );
}

/** Archive the selected link: its QR then sends people to / and stops counting scans. Sign-ups already in stay. */
export function ArchiveLink({ id, slug }: { id: string; slug: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function go() {
    if (!window.confirm(`Archive /j/${slug}? Scanning it will open the home page instead, and new scans stop counting. Its sign-ups stay.`)) return;
    setBusy(true);
    setError("");
    const r = await post({ action: "archive", id });
    setBusy(false);
    if (!r.ok) return setError(r.error!);
    router.push("/admin/share");
    router.refresh();
  }
  return (
    <div className="flex flex-col items-center gap-1">
      <button type="button" onClick={go} disabled={busy} className="inline-flex min-h-11 items-center px-3 text-[14px] font-semibold text-muted underline-offset-4 hover:text-text hover:underline disabled:opacity-60">
        {busy ? "Archiving…" : "Archive this link"}
      </button>
      {error && <p role="alert" className="text-[14px] text-negative">{error}</p>}
    </div>
  );
}
