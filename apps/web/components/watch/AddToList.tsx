"use client";
// My list: find a bet and save it without leaving the page (Dec 24: the only way in was a star on some other page). Each result carries the
// same star as everywhere, so saving, the plan's limit and a failed save work the same.
import { LinkPending } from "@/components/shell/LinkPending";
import { KALSHI_ID_PREFIX } from "@/lib/kalshiId";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { input } from "@/components/kit";
import { cutLine, foundLine, useBetSearch } from "@/components/search/useBetSearch";
import { hitPays } from "@/lib/mult";
import { useCollection } from "@/lib/repo/hooks";
import { useEntitlements } from "@/lib/entitlements";
import { betHref, opensPage } from "@/components/market/drawer";
import { WatchStar } from "./WatchStar";

export function AddToList() {
  const [q, setQ] = useState("");
  const params = useSearchParams();
  const found = useBetSearch(q, true);
  const list = useCollection("watchlist");
  const { quota, known } = useEntitlements();
  const full = known && list.length >= quota("watchlist");
  const line = foundLine(found);
  return (
    <div data-testid="add-to-list" className="flex flex-col gap-2">
      <input type="search" className={input} value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
        placeholder="Add a bet: search a team, city or topic" aria-label="Search for a bet to save" />
      {full && q.trim() !== "" && <p className="text-sm text-muted">Your list is full. Remove a bet first, or <Link href="/pricing" className="text-accent-hover underline underline-offset-4">see plans<LinkPending late /></Link>.</p>}
      {line && <p role="status" className="text-sm text-muted">{line}</p>}
      {found !== "failed" && !!found?.length && (
        <ul className="divide-y divide-border rounded-card border border-border bg-surface">
          {found.map((h) => (
            <li key={`${h.id}|${h.side_index}`} data-testid="add-hit" className="flex min-h-12 items-center justify-between gap-2 py-0.5 pl-4 pr-1.5">
              <Link href={betHref(h.id, h.side_index, "", params)} scroll={opensPage(betHref(h.id, h.side_index, ""))} className="min-w-0 flex-1 py-2 text-sm leading-snug hover:text-accent-hover">
                {h.question}
                <span className="block text-xs text-muted">{h.outcome}{h.pays ? ` · pays ${hitPays(h)}` : ""}</span>
                {h.id.startsWith(KALSHI_ID_PREFIX) && <LinkPending late />}
              </Link>
              <WatchStar marketId={h.id} side={h.side_index} />
            </li>
          ))}
        </ul>
      )}
      {cutLine(found) && <p className="text-sm text-muted">{cutLine(found)}</p>}
    </div>
  );
}
