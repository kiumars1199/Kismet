"use client";
// The search box on All markets, on a phone (Dec 24): the only one was behind the small icon in the header, on a page of thousands of bets.
// It writes the same ?q= the header's search does; from the first letter on it replaces that one history entry, so Back leaves the page's search.
import { useEffect, useRef, useState } from "react";
import { useEarlyText } from "@/lib/earlyText";

export function ListSearch({ q, onChange }: { q?: string; onChange: (q: string | undefined, replace: boolean) => void }) {
  const [text, setText] = useState(q ?? "");
  const box = useRef<HTMLInputElement>(null);
  useEarlyText(box, setText);
  const sent = useRef(q ?? "");
  const send = useRef(onChange);
  useEffect(() => { send.current = onChange; });
  // the address changed by itself (Back, "Clear search", a chip): the box follows. Not after its own words, which may be older than what is typed now.
  useEffect(() => { if ((q ?? "") !== sent.current) { sent.current = q ?? ""; setText(q ?? ""); } }, [q]);
  useEffect(() => {
    const words = text.trim();
    if (words === sent.current || words.length === 1) return;
    const t = setTimeout(() => { const replace = sent.current !== ""; sent.current = words; send.current(words || undefined, replace); }, 250);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <form role="search" aria-label="Search this list" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); /* the keyboard goes, the bets show */ }} className="md:hidden">
      <input ref={box} type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={120} value={text} onChange={(e) => setText(e.target.value)}
        aria-label="Search all bets" placeholder="Search a team, city or topic" data-testid="markets-search"
        className="min-h-14 w-full rounded-[18px] border border-border bg-surface px-4 text-[17px] text-text placeholder:text-muted focus:border-accent focus:outline-none" />
    </form>
  );
}
