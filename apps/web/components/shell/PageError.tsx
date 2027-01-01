"use client";
// 500 (T-76): an error in a page keeps the shell. Lane O's Sentry picks errors up from here.
// Dec 24: this was app/error.tsx. Next loads that as a small file of its own on every visit, and when it was the last script to arrive (as it
// can be on any phone network) React gave up on the server's page and drew the whole of it again: slower, and anything typed was lost. Imported
// by the layout, it comes with the code every page needs anyway. Same place in the tree, same screen. e2e/first-load.spec.ts.
import { unstable_rethrow, usePathname } from "next/navigation";
import Link from "next/link";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { Component, startTransition, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import "./translateGuard";   // a translated page must not end on this screen: see that file
import { btnGhost, btnPrimary } from "@/components/kit/classes";   // not the kit: its client code would load on every page

/** A page's script file that is no longer on the server. Every deploy replaces them; a tab opened before it still asks for the old
 *  ones the first time it goes to a page it has not shown yet. (Also a file cut off by a dropped connection.) */
export const staleBuild = (error: unknown): boolean => {
  const e = error as { name?: unknown; message?: unknown } | null;
  return /ChunkLoadError|Loading (?:CSS )?chunk \S+ failed|dynamically imported module|Importing a module script failed/i.test(`${String(e?.name ?? "")} ${String(e?.message ?? "")}`);
};
const RELOADED_KEY = "me:reloaded-for-build";
const AGAIN_AFTER_MS = 60_000;
/** True once per minute, and only where it can be remembered: a reload that did not help must not loop. */
export function mayReloadNow(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_KEY));
    if (Number.isFinite(last) && last > 0 && now - last < AGAIN_AFTER_MS) return false;
    sessionStorage.setItem(RELOADED_KEY, String(now));
    return sessionStorage.getItem(RELOADED_KEY) === String(now);
  } catch { return false; }
}
/** Someone leaving looks the same: Safari cancels a page's unfinished script files the moment a link is tapped, each ends as a missing file, and the
 *  reload took the place of the page they were going to (Dec 25: they landed back where they were). So it waits a moment, longer when the browser
 *  has said the page is being left; the page they tapped for arrives meanwhile, and this one is gone with its timer. */
let leftAt = 0;
if (typeof window !== "undefined") window.addEventListener("beforeunload", () => { leftAt = Date.now(); });
export const reloadWaitMs = (now = Date.now()): number => (now - leftAt < 10_000 ? 10_000 : 1_200);
export const UPDATED_TITLE = "Kismet was just updated";
export const UPDATED_TEXT = "This page was open while we updated the site. Reload to get the new version.";
export const CUT_TITLE = "This page didn't finish loading";
export const CUT_TEXT = "The connection dropped while it was loading. Reload to try again.";

/** The file the error names, else one of this page's own script files: after a deploy both are gone from the server. */
const fileToCheck = (error: unknown): string | null => {
  const e = error as { request?: unknown; message?: unknown } | null;
  const named = typeof e?.request === "string" && e.request ? e.request : /https?:\/\/[^\s)]+/.exec(String(e?.message ?? ""))?.[0];
  if (named) return named;
  return typeof document === "undefined" ? null : document.querySelector<HTMLScriptElement>('script[src*="/_next/static/chunks/"]')?.src || null;
};
const CHECK_MS = 4_000;
/** True only when the server itself says the file is gone. Dec 25: a file fails to load for another reason too. Safari stops a page's
 *  unfinished loads the moment the person taps a link or a button that leaves it, and that looked the same as a deploy: the page reloaded
 *  itself, and the reload cancelled where they were going (seen in e2e/overhaul-iphone on WebKit). A file that is still on the server
 *  was cut off, not replaced: no reload by itself then. */
export async function reallyGone(error: unknown): Promise<boolean> {
  const url = fileToCheck(error);
  if (!url) return false;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), CHECK_MS);
  try {
    const res = await fetch(url, { method: "HEAD", cache: "no-store", signal: stop.signal });
    return res.status === 404 || res.status === 410;
  } catch { return false; } finally { clearTimeout(timer); }
}

/** Dec 25: with the old file gone the visitor landed on "Something went wrong on our side", and "Try again" could not help: the failed
 *  file is remembered, so it failed again. Only reloading the page gets the new files. So that is done for them, once, when the server
 *  confirms the file is gone; if it does not help (or there is no connection: a reload would swap this page for the browser's own), the
 *  screen says what happened and its button reloads. */
function Updated({ error }: { error: unknown }) {
  const [phase, setPhase] = useState<"checking" | "reloading" | "updated" | "cut">("checking");
  // as the screen below: once this one has something to say, its heading takes the focus the page took with it
  const said = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const at = document.activeElement;
    if ((phase === "updated" || phase === "cut") && (!at || at === document.body || !!at.closest("main"))) said.current?.focus({ preventScroll: true });
  }, [phase]);
  useEffect(() => {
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
  }, [error]);
  if (phase === "checking") return <section className="mx-auto max-w-xl py-16 md:py-24" aria-busy="true" />;   // a moment: no screen to flash
  if (phase === "reloading") return <section className="mx-auto max-w-xl py-16 md:py-24"><p role="status" className="text-[15px] text-muted">Getting the latest version…</p></section>;
  return (
    <section className="mx-auto flex max-w-xl flex-col items-start gap-4 py-16 md:py-24">
      <h1 ref={said} tabIndex={-1} className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] outline-none md:text-[40px]">{phase === "updated" ? UPDATED_TITLE : CUT_TITLE}</h1>
      <p className="text-[15px] leading-relaxed text-muted">{phase === "updated" ? UPDATED_TEXT : CUT_TEXT}</p>
      <button type="button" onClick={() => window.location.reload()} className={`${btnPrimary} mt-2 min-h-12`} data-testid="reload-for-update">Reload</button>
    </section>
  );
}

function Screen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  // "Try again" only drew again what the server had already sent (Jan 1): when the page failed on the server, that is the failure
  // itself, so the same screen came straight back however long the visitor waited, and the only way on was to reload by hand. It asks
  // the server for the page again first. Together, so the screen stays until the new answer is here. The router is read from its
  // context, not useRouter(): this screen must never be what throws.
  const router = useContext(AppRouterContext);
  const again = () => startTransition(() => { router?.refresh(); reset(); });
  // A tap on a link to the page that failed (its own tab in the bar, its row in the menu) is a navigation to where we already are:
  // the address does not change, so the error stayed and the tap did nothing (Jan 1). It is a "try again" too.
  const retry = useRef(again);
  retry.current = again;
  const updating = staleBuild(error);   // that screen reloads the page by itself: a "try again" would take its timer away
  // This screen takes a page's place without a word (Jan 1, accessibility read): whatever had the focus is gone with the page, so a
  // screen reader said nothing and a keyboard started again from the logo. Its heading takes the focus, which also reads it out.
  const heading = useRef<HTMLHeadingElement>(null);
  // Not from someone who is in the header or the bar (review, Jan 1): their place is still there, and is theirs.
  // They are told instead (the link they pressed in the bar is the usual way to a page that fails).
  const [told, setTold] = useState(false);
  useEffect(() => {
    if (updating) return;
    const at = document.activeElement;
    if (!at || at === document.body || !!at.closest("main")) heading.current?.focus({ preventScroll: true });
    else setTold(true);
  }, [updating]);
  useEffect(() => {
    if (updating) return;
    const onClick = (e: MouseEvent) => {
      // no "was it handled already?" check: the site's own links handle their taps themselves, and those are the ones meant
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.origin !== window.location.origin) return;
      if (a.pathname !== window.location.pathname || a.search !== window.location.search || a.hash) return;
      // The link's own navigation is called off: it would go to where we are, and the router drops a refresh that a navigation
      // follows, then draws the failed page from its memory again (review, Jan 1). This is the only thing the tap does.
      e.preventDefault();
      retry.current();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [updating]);
  if (updating) return <Updated error={error} />;
  return (
    <section className="mx-auto flex max-w-xl flex-col items-start gap-4 py-16 md:py-24">
      {told && <p role="alert" className="sr-only">Something went wrong on our side</p>}
      <p className="font-heading text-sm font-semibold tabular-nums text-negative">500</p>
      <h1 ref={heading} tabIndex={-1} className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] outline-none md:text-[40px]">Something went wrong on our side</h1>
      <p className="text-[15px] leading-relaxed text-muted">
        Try again in a moment. If it keeps happening, the <Link href="/status" className="text-accent-hover underline underline-offset-4">status page</Link> shows
        whether the data is refreshing.
      </p>
      {error.digest && <p className="text-xs text-muted">Reference: <code className="tabular-nums">{error.digest}</code></p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={again} className={btnPrimary}>Try again</button>
        {/* on Today already this goes nowhere new: the listener above makes it try again */}
        <Link href="/" className={btnGhost}>Go to Today</Link>
      </div>
    </section>
  );
}

type Props = { path: string; children: ReactNode };
type State = { error: (Error & { digest?: string }) | null; path: string };

export class Boundary extends Component<Props, State> {
  state: State = { error: null, path: this.props.path };
  static getDerivedStateFromError(error: Error): Partial<State> {
    unstable_rethrow(error);   // a redirect or a missing page is Next's to handle
    return { error };
  }
  /** Going to another page leaves the error behind. */
  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.path === state.path ? null : { error: null, path: props.path };
  }
  reset = () => this.setState({ error: null });
  render() {
    return this.state.error ? <Screen error={this.state.error} reset={this.reset} /> : this.props.children;
  }
}

export function PageError({ children }: { children: ReactNode }) {
  return <Boundary path={usePathname() ?? ""}>{children}</Boundary>;
}
