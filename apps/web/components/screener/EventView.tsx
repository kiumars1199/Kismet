"use client";

// /event/[id] (T-25): every market in one event, same table as /markets; weather events add a bucket chart.
import { RiskNote } from "@/components/trade/RiskNote";
import { VenueAvailability } from "@/components/venues/VenueAvailability";
import { ClosesLine, useNow } from "@/components/clock";
import { ExternalLink } from "@/components/kit/icons";
import { Breadcrumbs } from "@/components/shell/Breadcrumbs";
import { topicCrumb } from "@/components/market/labels";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { fetchMeta } from "@/lib/api-core";
import { useCameBack } from "@/lib/online";
import dynamic from "next/dynamic";
import type { EventResponse } from "@/lib/api";
import { comparator } from "@/lib/filters/apply";
import type { FilterState } from "@/lib/filters/state";
import { cleanEventLine, formatCount } from "@/lib/format";
import { useProfile } from "@/lib/repo/hooks";
import { MarketCard } from "@/components/market/MarketCard";
import { MarketTable } from "./MarketTable";
import { useDesktop } from "./useDesktop";

// "… be 28°C on …", "… 70–71°F …", "… 18°C or higher …": the bucket is the temperature text in the question.
const BUCKET = /(-?\d+(?:[–-]\d+)?°[CF](?: or (?:higher|below|lower))?)/;
/** The chart library loads only for an event that has the chart (three or more temperature ranges). */
const BucketChart = dynamic(() => import("./BucketChart").then((m) => m.BucketChart), { ssr: false, loading: () => <div aria-hidden="true" className="h-[290px] animate-pulse rounded-card bg-muted-bg" /> });

function bucketsOf(ev: EventResponse) {
  return ev.markets.flatMap((m) => {
    const b = m.question.match(BUCKET)?.[1];
    const yes = m.sides[0];
    return b && yes ? [{ b, says: yes.ask, won: yes.win_prob }] : [];
  }).sort((x, y) => parseFloat(x.b) - parseFloat(y.b) || (/below|lower/.test(x.b) ? -1 : /higher/.test(x.b) ? 1 : 0));
}

export function EventView({ ev }: { ev: EventResponse }) {
  const [sort, setSort] = useState<FilterState["sort"]>({ key: "roi", dir: "desc" });
  const desktop = useDesktop();
  // The bets come with the page, so a phone left on it for hours came back to the old prices (Dec 28). Asked for only once our server has
  // answered: a refresh with no connection would leave the page for the browser's error screen.
  const router = useRouter();
  useCameBack(() => void fetchMeta().then(() => router.refresh(), () => {}));
  const pro = useProfile().numbers_mode === "pro";
  const flagged = new Set(ev.flags.filter((f) => f.execution?.verdict !== "not worth it").map((f) => f.id));
  const rows = ev.markets.map((m) => ({ market: ev.flags.find((f) => f.id === m.id) ?? m, side: m.best })).sort(comparator(sort));
  const first = ev.markets[0];
  const now = useNow(30_000);   // keeps up with the "Closes in" line above it
  const closed = ev.markets.length > 0 && ev.markets.every((m) => m.closes_at * 1000 <= now);   // "Closed" stood above "10 open bets" (Dec 24)
  const buckets = first?.category === "weather" ? bucketsOf(ev) : [];

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
      <header>
        <Breadcrumbs className="mb-3" items={[{ label: "Today", href: "/" }, ...(first ? [topicCrumb(first)] : []), { label: cleanEventLine(ev.event) }]} />
        {first && <p className="text-xs text-muted"><ClosesLine at={first.closes_at} cap /></p>}
        <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-tight md:text-[34px]">{cleanEventLine(ev.event)}</h1>
        <p className="mt-1.5 text-sm text-muted">
          {closed
            ? `Betting has closed. ${ev.markets.length === 1 ? "The bet below shows" : `The ${formatCount(ev.markets.length)} bets below show`} the last price we saw.`
            : flagged.size > 0
            ? `${formatCount(flagged.size)} of ${formatCount(ev.markets.length)} ${ev.markets.length === 1 ? "bet here is a" : "bets here are"} best ${flagged.size === 1 ? "bet" : "bets"}.`
            : `${formatCount(ev.markets.length)} open ${ev.markets.length === 1 ? "bet" : "bets"}; none is priced below how often similar bets won.`}
          {ev.slug && (
            <><VenueAvailability venue="polymarket_intl" className="mt-1 !text-left" /> <a href={`https://polymarket.com/event/${ev.slug}`} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap text-accent-hover hover:text-accent-soft">Open on Polymarket <ExternalLink size={14} className="inline-block align-[-2px]" /></a> <RiskNote className="inline" /></>
          )}
        </p>
      </header>
      {buckets.length >= 3 && <BucketChart data={buckets} />}
      {desktop !== false && (
        <div className={desktop ? undefined : "hidden md:block"}>
          <MarketTable items={rows.map((r) => ({ kind: "row" as const, r }))} sort={sort} onSort={setSort} pro={pro} />
        </div>
      )}
      {desktop !== true && (
        <ul className={`flex flex-col gap-2.5 ${desktop === false ? "" : "md:hidden"}`}>
          {rows.map((r) => <li key={r.market.id} className="card-offscreen"><MarketCard r={r} pro={pro} inEvent /></li>)}
        </ul>
      )}
    </div>
  );
}
