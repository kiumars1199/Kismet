"use client";
// 500 (T-76): an error in a page keeps the shell. Lane O's Sentry picks errors up from here.
// Dec 24: this was app/error.tsx. Next loads that as a small file of its own on every visit, and when it was the last script to arrive (as it
// can be on any phone network) React gave up on the server's page and drew the whole of it again: slower, and anything typed was lost. Imported
// by the layout, it comes with the code every page needs anyway. Same place in the tree, same screen. e2e/first-load.spec.ts.
import { unstable_rethrow, usePathname } from "next/navigation";
import Link from "next/link";
import { Component, useEffect, type ReactNode } from "react";
import "./translateGuard";   // a translated page must not end on this screen: see that file
import { btnGhost, btnPrimary } from "@/components/kit/classes";   // not the kit: its client code would load on every page

function Screen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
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
