"use client";
// After load (paid mode only): ask /api/me who this is, switch My data to the account (SupabaseRepo),
// offer the one-time import of this browser's data (docs/08), and show the dev-only billing banner.
import { useEffect, useRef, useState } from "react";
import { SaveFailed } from "@/components/auth/SaveFailed";
import { Dialog, btn, btnPrimary } from "@/components/kit";
import { loadMe, meChanged, useMe } from "@/lib/me";
import { announceAccount, onAccountElsewhere, onSavedElsewhere } from "@/lib/auth/tab-signal";
import { rememberEmailWait } from "@/lib/auth/email-wait";
import { keepDraft } from "@/lib/auth/form-draft";
import { DEMO_MODE, getLocalRepo, setRepo, storeFailed, type CollectionName, type Repo } from "@/lib/repo";
import { loadAccount, openAccount } from "@/lib/repo/boot";
import { fetchEnds } from "@/lib/fetchEnds";
import { isOffline, useCameBack } from "@/lib/online";

const NAMES: CollectionName[] = ["presets", "dashboards", "watchlist", "alert_rules", "alert_events", "journal"];
const askedKey = (uid: string) => `me:v1:import_asked:${uid}`;

/** Signed-out visitors only reach public pages (T-276); saving anything there sends them to sign up. */
function guestRepo(local: Repo): Repo {
  const toLogin = () => {
    window.location.assign(`/signup?next=${encodeURIComponent(location.pathname + location.search)}`);
    return Promise.reject(new Error("Sign in to save"));
  };
  return new Proxy(local, {
    get(target, key) {
      const v = (target as unknown as Record<PropertyKey, unknown>)[key];
      if (typeof key === "string" && (NAMES as string[]).includes(key)) return { ...(v as object), insert: toLogin };
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}

function summary(counts: Partial<Record<CollectionName, number>>) {
  const words: [CollectionName, string, string][] = [
    ["presets", "saved view", "saved views"], ["watchlist", "bet in My list", "bets in My list"],
    ["journal", "bet in My bets", "bets in My bets"], ["alert_rules", "alert", "alerts"], ["dashboards", "dashboard", "dashboards"],
  ];
  const parts = words.filter(([k]) => counts[k]).map(([k, one, many]) => `${counts[k]} ${counts[k] === 1 ? one : many}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0] ?? "";
}

export function AuthBoot() {
  const me = useMe();
  const [offer, setOffer] = useState<{ uid: string; counts: Partial<Record<CollectionName, number>> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const account = useRef<Awaited<ReturnType<typeof openAccount>> | null>(null);
  // a page left open: another plan or account meanwhile needs a page of its own; else what was saved on another device
  useCameBack(() => { if (!DEMO_MODE) void meChanged().then((yes) => { if (yes) window.location.reload(); else void account.current?.refresh(); }); });
  // signed in (or out) in another tab of this browser: this tab's page is for someone else now (lib/auth/tab-signal.ts)
  const uid = me ? me.user?.id ?? null : undefined;   // undefined: not known yet
  useEffect(() => { if (!DEMO_MODE && uid !== undefined) announceAccount(uid); }, [uid]);
  // Signed in: the "Check your email" screen this tab was keeping is over (Dec 28). It is kept for 15 minutes so a refresh, or coming
  // back from the mail app, finds it again. But once the link had been opened in this same tab, Back from Today, or signing out and
  // tapping Sign up, still showed "We sent a sign-in link to… It works once": a link that was already used.
  useEffect(() => { if (!DEMO_MODE && uid) { rememberEmailWait(null); keepDraft(null); /* and the half-filled form: lib/auth/form-draft.ts */ } }, [uid]);
  useEffect(() => (DEMO_MODE ? undefined : onAccountElsewhere(() => { void meChanged().then((yes) => { if (yes) window.location.reload(); }); })), []);
  useEffect(() => (DEMO_MODE ? undefined : onSavedElsewhere(() => void account.current?.refresh())), []);   // a bet saved, an alert deleted… there

  useEffect(() => {
    if (DEMO_MODE) { void loadMe(); return; }   // #17/#73: demo has no layout hint; the header's Combos/Kalshi links come from /api/me
    let live = true;
    // The signal came back after the last try: My bets, My list and the plan stayed unloaded until someone tapped Try again (Dec 27).
    const again = () => {
      if (document.visibilityState === "hidden" || isOffline()) return;
      stopWaiting();
      void boot();
    };
    const stopWaiting = () => { window.removeEventListener("online", again); document.removeEventListener("visibilitychange", again); };
    const boot = async () => {
      const got = await loadAccount(() => live);
      if (!live) return;
      if (!got) {
        storeFailed();
        window.addEventListener("online", again);
        document.addEventListener("visibilitychange", again);
        return;
      }
      if (!got.me.auth) { setRepo(getLocalRepo()); return; }   // no accounts in this build: this browser is the store
      if (!got.repo || !got.me.user) { setRepo(guestRepo(getLocalRepo())); return; }
      setRepo(account.current = got.repo);
      const m = { user: got.me.user };
      const local = getLocalRepo();
      const counts = Object.fromEntries(NAMES.filter((n) => n !== "alert_events").map((n) => [n, local.snapshot(n).length]).filter(([, c]) => c));
      let asked = true;
      try { asked = localStorage.getItem(askedKey(m.user.id)) === "1"; } catch { /* storage off */ }
      if (live && !asked && Object.keys(counts).length) setOffer({ uid: m.user.id, counts });
    };
    void boot();
    return () => { live = false; stopWaiting(); };
  }, []);

  async function importNow() {
    if (!offer) return;
    setBusy(true); setFailed(false);
    const local = getLocalRepo();
    const body = { profile: local.profileSnapshot(), ...Object.fromEntries(NAMES.map((n) => [n, local.snapshot(n)])) };
    const res = await fetchEnds("/api/data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ import: body }) }, 60_000).catch(() => null);   // one row at a time there: a long list takes a while
    // No connection left it on "Importing…"; a refusal closed it and never offered again (Dec 24). The items are still in this browser: say so.
    if (!res?.ok) { setBusy(false); setFailed(true); return; }
    const { imported = {} } = (await res.json().catch(() => ({}))) as { imported?: Partial<Record<CollectionName, number>> };
    try {
      // only the lists that arrived whole: a row the account had no room for is saved nowhere but here (Dec 25: all of them were removed)
      for (const n of NAMES) if ((imported[n] ?? 0) >= local.snapshot(n).length) localStorage.removeItem(`me:v1:${n}`);
      localStorage.removeItem("me:v1:profile");
    } catch { /* storage off */ }
    await openAccount().then((r) => setRepo(account.current = r), () => {});   // they are in: the next page load shows them
    done();
  }
  function done() {
    try { if (offer) localStorage.setItem(askedKey(offer.uid), "1"); } catch { /* storage off */ }
    setBusy(false);
    setOffer(null);
  }

  return (
    <>
      <SaveFailed />
      {me && !me.demo && !me.billing && process.env.NODE_ENV !== "production" && (
        <p role="status" className="fixed bottom-20 left-4 z-40 rounded-input border border-border bg-raised px-3 py-1.5 text-xs text-muted shadow md:bottom-4">
          Dev: Stripe not configured
        </p>
      )}
      <Dialog open={!!offer} onClose={done} title="Bring your saved items?">
        <p className="text-sm leading-relaxed text-soft">
          This browser has {offer && summary(offer.counts)}. Import them into your account? They&apos;ll then be on every device
          you sign in on, and removed from this browser.
        </p>
        {failed && <p role="alert" className="text-sm text-warning">Couldn&apos;t import them. They&apos;re still saved in this browser. Check your connection and try again.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn} onClick={done} disabled={busy}>Not now</button>
          <button type="button" className={btnPrimary} onClick={importNow} disabled={busy}>{busy ? "Importing…" : "Import"}</button>
        </div>
      </Dialog>
    </>
  );
}
