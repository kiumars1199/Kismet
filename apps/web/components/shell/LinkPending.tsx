"use client";
// Marc, Dec 22 ("if someone presses a button it has to be disgustingly quick"): a tap on a bet that opens its own page showed nothing until
// the server answered. Put this inside the <Link>: the moment the tap starts, the page's shape covers the old one, until the page is there. It
// starts under the header and stays under the phone's tab bar, so another tab can still be tapped.
// `late`: for a page fetched ahead, which is usually there in 0.1 s: the shape shows only when it isn't (no flash).
import { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FormSkeleton, PageSkeleton } from "./PageSkeleton";

const LATE_MS = 150;

// Where the last tapped link goes. The shape shown while a page opens is a list of cards, which is wrong for the two pages that are a
// form (Jan 1): noted here once for every link, so no link has to say what it opens.
let lastPath = "";
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => {
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
    lastPath = a instanceof HTMLAnchorElement && a.origin === window.location.origin ? a.pathname : "";
  }, true);
}
/** The pages that are one narrow form. */
export const isFormPage = (path: string) => path === "/signup" || path === "/login";

/** `preview`: what the page will show, drawn from what the list already knows (a bet's title, payout and price); without it, grey shapes.
 *  inert: it is there to read for a moment, and the real page's buttons take over when it lands. */
export function LinkPending(props: { late?: boolean; preview?: () => ReactNode }) {
  return <Opening pending={useLinkStatus().pending} {...props} />;
}

/** The same for a page opened by code, which is no <Link>: a bet picked in the search box closed the list and then showed nothing until the
 *  bet's page was there (Dec 28). `push` in place of router.push, and `opening` anywhere in what stays on screen after the tap. */
export function usePush(): { push: (href: string, opts?: { scroll?: boolean }) => void; opening: ReactNode } {
  const router = useRouter();
  const [pending, start] = useTransition();
  const push = useCallback((href: string, opts?: { scroll?: boolean }) => {
    lastPath = href.replace(/[?#].*$/, "");   // this page, not the last link tapped: Enter in the search box is no tap, and showed a form's shape for a bet after a visit to Log in
    start(() => (opts ? router.push(href, opts) : router.push(href)));
  }, [router]);
  return { push, opening: <Opening pending={pending} late /> };
}

function Opening({ pending, late = false, preview }: { pending: boolean; late?: boolean; preview?: () => ReactNode }) {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!pending || !late) return;
    const t = setTimeout(() => setWaited(true), LATE_MS);
    return () => { clearTimeout(t); setWaited(false); };
  }, [pending, late]);
  if (!pending || (late && !waited)) return null;
  const top = Math.max(0, document.querySelector("header")?.getBoundingClientRect().bottom ?? 0);
  return createPortal(
    <div data-testid="opening" style={{ top }} className="fixed inset-x-0 bottom-0 z-[35] overflow-hidden bg-background px-4 pt-4 min-[380px]:px-5 [@media(max-height:700px)]:pt-2 md:px-8 md:pt-6">{preview ? <div inert>{preview()}</div> : isFormPage(lastPath) ? <FormSkeleton /> : <PageSkeleton />}</div>,
    document.body,
  );
}
