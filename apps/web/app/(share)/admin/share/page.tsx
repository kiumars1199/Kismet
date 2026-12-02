// /admin/share (T-adm1, docs/design/ui-v2/AdminShare): a big QR for one campaign link, its counts, and the list of
// links. Admins only (requireAdmin → 404 for anyone else). The QR is drawn here on the server from the pinned `qrcode`
// package; no third-party QR service sees the link.
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/server";
import { campaignUrl, dayStart, displayUrl, type LinkStats } from "@/lib/campaigns/core";
import { qrSvgPath } from "@/lib/campaigns/qr";
import { listLinks } from "@/lib/campaigns/server";
import { siteUrl } from "@/lib/email";
import { requestZone } from "@/lib/zone-server";
import { ArchiveLink, NewLink, ShareButtons } from "@/components/admin/share/Controls";
import { btnAccent, card, tight } from "@/components/admin/share/ice";

type Props = { searchParams: Promise<{ link?: string | string[] }> };

const n = (v: number) => v.toLocaleString("en-US");

export default async function AdminSharePage({ searchParams }: Props) {
  const { db } = await requireAdmin();
  const q = (await searchParams).link;
  const want = Array.isArray(q) ? q[0] : q;
  let links: LinkStats[] = [];
  let missing = false;
  try {
    links = await listLinks(db, dayStart(Date.now(), await requestZone()));
  } catch (e) {
    console.error("[admin share] list:", (e as Error).message);
    missing = true;
  }
  const live = links.filter((l) => !l.archived_at);
  const archived = links.filter((l) => l.archived_at);
  const sel = live.find((l) => l.slug === want) ?? live[0];
  const origin = siteUrl();

  return (
    <div className="relative -mx-4 -my-6 min-h-[calc(100dvh-4rem)] overflow-hidden bg-[#0A0D12] px-4 pb-28 pt-4 md:pb-10 text-[#F2F6FA] md:mx-auto md:my-0 md:max-w-[430px] md:rounded-[18px]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(60%_70%_at_50%_0%,rgba(140,203,255,0.14),transparent_70%)]" />
      <div className="relative flex flex-col gap-5">
        <header className="flex min-h-11 items-center gap-2">
          <Link href="/admin" aria-label="Back to admin" className="-ml-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-[#A0AAB8] hover:bg-[#18202B] hover:text-[#F2F6FA]">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
          </Link>
          <h1 className={`${tight} text-[17px] font-bold`}>Admin · Share</h1>
        </header>

        {missing && (
          <p role="alert" className={`${card} p-4 text-[14px] text-[#A0AAB8]`}>
            Campaign links aren&apos;t set up yet. Apply <code className="text-[#F2F6FA]">supabase/migrations/20261201000000_campaign_links.sql</code>, then reload.
          </p>
        )}

        {sel ? <Selected link={sel} origin={origin} /> : !missing && (
          <p className={`${card} p-4 text-center text-[15px] text-[#A0AAB8]`} data-testid="share-empty">Make your first link below. It gets its own QR code and counts.</p>
        )}

        {!missing && (
          <section aria-labelledby="links-h" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-y-3">
              <h2 id="links-h" className={`${tight} text-[17px] font-bold`}>Campaign links</h2>
              <NewLink origin={origin} startOpen={live.length === 0} />
            </div>
            {live.length > 0 && (
              <ul className="flex flex-col" data-testid="share-links">
                {live.map((l) => <Row key={l.id} link={l} on={l.id === sel?.id} />)}
              </ul>
            )}
            {archived.length > 0 && (
              <details className="group">
                <summary className="inline-flex min-h-11 cursor-pointer items-center text-[14px] font-semibold text-[#A0AAB8] hover:text-[#F2F6FA]">Archived ({archived.length})</summary>
                <ul className={`${card} divide-y divide-[#212A36] overflow-hidden opacity-80`} data-testid="share-archived">
                  {archived.map((l) => (
                    <li key={l.id} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5">
                      <div className="min-w-0"><p className="truncate text-[15px] font-semibold">{l.name}</p><p className="truncate text-[13px] text-[#8A95A5]">/j/{l.slug} · archived</p></div>
                      <p className="shrink-0 text-right text-[13px] text-[#A0AAB8]"><span className={`${tight} text-[17px] font-bold text-[#F2F6FA]`}>{n(l.signups_total)}</span> sign-ups</p>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}

        <p className="text-[13px] leading-5 text-[#8A95A5]">
          Scanning opens a one-tap Google sign-up, then straight to today&apos;s best bets. Each link tracks its own sign-ups.
        </p>
      </div>
    </div>
  );
}

function Selected({ link, origin }: { link: LinkStats; origin: string }) {
  const url = campaignUrl(origin, link.slug);
  const qr = qrSvgPath(url);
  return (
    <section aria-label={`${link.name} link`} className="flex flex-col items-center gap-4" data-testid="share-selected" data-slug={link.slug}>
      <div className="flex w-full flex-col items-center gap-3 rounded-[22px] border border-[#212A36] bg-[#121821] p-5">
      <div className="rounded-[20px] bg-white p-3">
        <svg width="220" height="220" viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" role="img" aria-label={`QR code for ${displayUrl(url)}`} data-testid="share-qr">
          <rect width={qr.size} height={qr.size} fill="#fff" />
          <path d={qr.d} fill="#06121D" />
        </svg>
      </div>
      <div className="text-center">
        <p className={`${tight} text-[17px] font-bold`}>{link.name}</p>
        <p className="text-[15px] font-semibold text-[#F2F6FA]" data-testid="share-url">{displayUrl(url)}</p>
      </div>
      <div className="grid w-full grid-cols-2 gap-2">
        <Link href={`/admin/share/qr?link=${encodeURIComponent(link.slug)}`} className={`${btnAccent} col-span-2`} data-testid="share-fullscreen">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
          Full screen
        </Link>
        <ShareButtons url={url} name={link.name} />
      </div>
      </div>
      <dl className="grid w-full grid-cols-3 gap-2">
        <Stat label="Scans today" value={link.scans_today} id="scans-today" />
        <Stat label="Sign-ups" sub="today" value={link.signups_today} id="signups-today" accent />
        <Stat label="All time" sub="sign-ups" value={link.signups_total} id="signups-total" />
      </dl>
      <p className="-mt-2 text-[13px] text-[#8A95A5]" data-testid="scans-total">{n(link.scans_total)} {link.scans_total === 1 ? "scan" : "scans"} all time</p>
      <ArchiveLink id={link.id} slug={link.slug} />
    </section>
  );
}

function Stat({ label, sub, value, id, accent }: { label: string; sub?: string; value: number; id: string; accent?: boolean }) {
  return (
    <div className="flex flex-col gap-1 rounded-[14px] border border-[#212A36] bg-[#121821] p-3">
      <dt className="text-[12px] font-bold uppercase leading-4 tracking-[0.08em] text-[#8A95A5]">{label}{sub && <span className="sr-only"> {sub}</span>}</dt>
      <dd className={`${tight} text-[26px] font-extrabold leading-8 tracking-[-0.02em] ${accent ? "text-[#8CCBFF]" : ""}`} data-testid={id}>{n(value)}</dd>
    </div>
  );
}

function Row({ link, on }: { link: LinkStats; on: boolean }) {
  return (
    <li className="border-b border-[#212A36]">
      <Link href={`/admin/share?link=${encodeURIComponent(link.slug)}`} aria-current={on ? "true" : undefined} data-testid={`share-row-${link.slug}`}
        className={`-mx-2 flex min-h-[60px] items-center gap-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-[#18202B] ${on ? "bg-[#18202B]" : ""}`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{link.name}</span>
          <span className="block truncate text-[13px] text-[#8A95A5]">/j/{link.slug}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className={`${tight} block text-[17px] font-bold leading-5`}>{n(link.signups_total)}</span>
          <span className="block text-[12px] text-[#8A95A5]">sign-ups</span>
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8A95A5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
      </Link>
    </li>
  );
}
