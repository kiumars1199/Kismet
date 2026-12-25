"use client";
// 500 (T-76): an error in a page keeps the shell. Lane O's Sentry picks errors up from here.
// Dec 24: this was app/error.tsx. Next loads that as a small file of its own on every visit, and when it was the last script to arrive (as it
// can be on any phone network) React gave up on the server's page and drew the whole of it again: slower, and anything typed was lost. Imported
// by the layout, it comes with the code every page needs anyway. Same place in the tree, same screen. e2e/first-load.spec.ts.
import { unstable_rethrow, usePathname } from "next/navigation";
import Link from "next/link";
import { Component, useEffect, useState, type ReactNode } from "react";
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

/** Dec 25: with the old file gone the visitor landed on "Something went wrong on our side", and "Try again" could not help: the failed
 *  file is remembered, so it failed again. Only reloading the page gets the new files. So that is done for them, once; if it does not
 *  help (or there is no connection: a reload would swap this page for the browser's own), the screen says what happened and its button reloads. */
function Updated() {
  const [reloading, setReloading] = useState(false);
  useEffect(() => {
    if (navigator.onLine === false || !mayReloadNow()) return;
    setReloading(true);
    const t = setTimeout(() => window.location.reload(), reloadWaitMs());
    return () => clearTimeout(t);
  }, []);
  if (reloading) return <section className="mx-auto max-w-xl py-16 md:py-24"><p role="status" className="text-[15px] text-muted">Getting the latest version…</p></section>;
  return (
    <section className="mx-auto flex max-w-xl flex-col items-start gap-4 py-16 md:py-24">
      <h1 className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[40px]">{UPDATED_TITLE}</h1>
      <p className="text-[15px] leading-relaxed text-muted">{UPDATED_TEXT}</p>
      <button type="button" onClick={() => window.location.reload()} className={`${btnPrimary} mt-2 min-h-12`} data-testid="reload-for-update">Reload</button>
    </section>
  );
}

function Screen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  if (staleBuild(error)) return <Updated />;
  return (
    <section className="mx-auto flex max-w-xl flex-col items-start gap-4 py-16 md:py-24">
      <p className="font-heading text-sm font-semibold tabular-nums text-negative">500</p>
      <h1 className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[40px]">Something went wrong on our side</h1>
      <p className="text-[15px] leading-relaxed text-muted">
        Try again in a moment. If it keeps happening, the <Link href="/status" className="text-accent-hover underline-offset-4 hover:underline">status page</Link> shows
        whether the data is refreshing.
      </p>
      {error.digest && <p className="text-xs text-muted">Reference: <code className="tabular-nums">{error.digest}</code></p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={reset} className={btnPrimary}>Try again</button>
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
