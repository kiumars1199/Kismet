"use client";
// Alert inbox list (F-23): used by the header bell and the Inbox tab on /alerts.
import { usePathname } from "next/navigation";
import { usePush } from "@/components/shell/LinkPending";
import { softNav } from "@/lib/softNav";
import { eventHref } from "@/components/alerts/eventHref";
import { ago } from "@/lib/format";
import { getRepo } from "@/lib/repo";
import { together } from "@/lib/together";
import { useCollection, useStoreState } from "@/lib/repo/hooks";
import { StoreNotice } from "@/components/auth/StoreNotice";
import type { AlertEvent } from "@/lib/repo/types";

export function useInbox() {
  const events = useCollection("alert_events");
  const last = [...events].sort((a, b) => b.fired_at.localeCompare(a.fired_at)).slice(0, 50);
  return { events: last, unread: events.filter((e) => !e.read_at).length };
}

export async function markAllRead() {
  const repo = getRepo();
  const now = new Date().toISOString();
  await together((await repo.alert_events.list()).filter((e) => !e.read_at), 100, (e) => repo.alert_events.update(e.id, { read_at: now }));
}

/** `push`: the bell's own, since the bell closes this list on a tap and the new page's outline must outlive it. */
export function InboxList({ events, onOpen, compact, push: given }: { events: AlertEvent[]; onOpen?: () => void; compact?: boolean; push?: (href: string) => void }) {
  const pathname = usePathname(), own = usePush(), push = given ?? own.push;
  const open = (e: AlertEvent) => {
    if (!e.read_at) void getRepo().alert_events.update(e.id, { read_at: new Date().toISOString() });
    onOpen?.();
    const href = eventHref(e, pathname, window.location.search);
    // softNav is for this same page (the drawer). A Kalshi bet has a page of its own: the address changed and nothing opened (Dec 25)
    if (href.split("?")[0] === pathname) softNav(href); else push(href);
  };
  const store = useStoreState();
  if (!events.length && store !== "ready") return <StoreNotice what="your alerts" className="px-4" />;
  if (!events.length) {
    return <p className="px-4 py-8 text-center text-sm text-muted">No alerts yet. New ones show up here.</p>;
  }
  return (
    <ul className="divide-y divide-border" data-testid="inbox">
      {own.opening}
      {events.map((e) => {
        const p = (e.payload ?? {}) as { title?: string; message?: string; rule_name?: string };
        return (
          <li key={e.id}>
            <button type="button" onClick={() => open(e)} className={`flex w-full gap-3 px-4 text-left hover:bg-raised ${compact ? "py-3" : "py-4"}`}>
              <span aria-hidden="true" className={`mt-1.5 size-2 flex-none rounded-full ${e.read_at ? "bg-transparent" : "bg-accent"}`} />
              <span className="min-w-0 flex-1">
                <span className={`line-clamp-2 break-words text-sm ${e.read_at ? "text-soft" : "font-semibold text-text"}`}>{p.title ?? `Market ${e.market_id}`}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-muted">{p.message}</span>
                <span className="mt-1 block text-xs text-muted">{p.rule_name ? `${p.rule_name} · ` : ""}{ago(Date.parse(e.fired_at) / 1000)}{e.read_at ? "" : <span className="sr-only"> · unread</span>}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
