// /admin/share/qr (T-adm1, docs/design/ui-v2/AdminQR): the selected campaign link's QR on a full white screen, for a
// phone held up at a table or a laptop on a stand. Admins only (requireAdmin → 404). Covers the site header and nav
// with a fixed layer instead of changing the global layout (the UI lane owns that).
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/server";
import { campaignUrl, dayStart, displayUrl } from "@/lib/campaigns/core";
import { qrSvgPath } from "@/lib/campaigns/qr";
import { listLinks } from "@/lib/campaigns/server";
import { siteUrl } from "@/lib/email";
import { requestZone } from "@/lib/zone-server";
import { tight } from "@/components/admin/share/ice";

type Props = { searchParams: Promise<{ link?: string | string[] }> };

export default async function AdminShareQrPage({ searchParams }: Props) {
  const { db } = await requireAdmin();
  const q = (await searchParams).link;
  const want = Array.isArray(q) ? q[0] : q;
  const links = await listLinks(db, dayStart(Date.now(), await requestZone())).catch(() => []);
  const live = links.filter((l) => !l.archived_at);
  const sel = live.find((l) => l.slug === want) ?? live[0];
  if (!sel) redirect("/admin/share");
  const url = campaignUrl(siteUrl(), sel.slug);
  const qr = qrSvgPath(url);

  return (
    <div className="fixed inset-0 z-[1000] overflow-y-auto bg-white text-[#0A0D12]" data-testid="share-qr-full" data-slug={sel.slug}>
      <Link href={`/admin/share?link=${encodeURIComponent(sel.slug)}`} aria-label="Close full screen"
        className="absolute right-3.5 top-[18px] inline-flex h-11 w-11 items-center justify-center rounded-full text-[#0A0D12] hover:bg-[#F1F4F7]">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </Link>
      <div className="flex min-h-full flex-col items-center justify-center gap-6 px-6 py-16 text-center">
        <p className={`${tight} flex items-center gap-2.5 text-[26px] font-extrabold tracking-[-0.01em]`}>
          <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="10" fill="#8CCBFF" />
            <path fill="#06121D" d="M9.15 25V7H12.55V14.15H13.01L18.85 7H23.19L15.68 15.87L23.45 25H18.97L13.01 17.7H12.55V25Z" />
          </svg>
          Kismet
        </p>
        <div className="flex size-[300px] max-h-[calc(100vw-4rem)] max-w-[calc(100vw-4rem)] items-center justify-center rounded-[24px] border-2 border-[#E3E8EE] bg-white">
          <svg viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" role="img" aria-label={`QR code for ${displayUrl(url)}`}
            className="h-[264px] w-[264px] max-h-[calc(100vw-6rem)] max-w-[calc(100vw-6rem)]">
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.d} fill="#000" />
          </svg>
        </div>
        <div className="flex flex-col gap-1">
          <h1 className={`${tight} text-[24px] font-extrabold leading-[1.2] tracking-[-0.02em]`}>Scan to see today&apos;s best bets</h1>
          <p className="text-[15px] text-[#4A5563]">Free to join · 30 seconds</p>
          <p className="mt-1 text-[15px] font-semibold text-[#2B6CB0]">{displayUrl(url)}</p>
        </div>
        <p className="text-[12px] text-[#6B7684]">Market analytics, not financial advice. Based on past results. 18+.</p>
      </div>
    </div>
  );
}
