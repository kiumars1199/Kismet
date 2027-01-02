// Shareable market page (T-25): the drawer's content as a page, server-rendered from the store.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { cache } from "react";
import type { MarketResponse } from "@/lib/api";
import { SlowDown, liveMarketBody, pageBudget, pageStore, pendingLine } from "@/lib/data/respond";
import { PendingState } from "@/components/screener/States";
import { SlowDownState } from "@/components/screener/SlowDownState";
import { cleanEventLine } from "@/lib/format";
import { betQuote } from "@/lib/betFigures";
import { chanceOf, wholePct } from "@/lib/ice-home";
import type { Market, Side, StoreMarket } from "@/lib/types";
import { MarketDetailPage } from "@/components/market/MarketDetailPage";
import { actionReserve } from "@/lib/trade/reserve";
import { InviteRef } from "@/components/share/InviteRef";
import { TeaserView } from "@/components/market/Teaser";
import { requestZone } from "@/lib/zone-server";
import { Breadcrumbs } from "@/components/shell/Breadcrumbs";
import { topicCrumb } from "@/components/market/labels";
import { authEnabled, getMe, getUser } from "@/lib/auth/server";
import { TEASER_DESCRIPTION, marketTeaser, onSide } from "@/lib/teaser";
import { shareableFacts } from "@/lib/share/card-data";
import { canBeta } from "@/lib/beta";
import { kalshiDetail, isKalshiId } from "@/lib/data/kalshi-detail";
import { NO_ANSWER, overBet } from "@/lib/data/kalshi-over";
import { polyOver } from "@/lib/data/poly-over";
import { getKalshiHomeStore, preloadKalshi } from "@/lib/data/kalshi-home";
import { nowFor } from "@/lib/filters/apply";
import { freeView } from "@/lib/data/gate";
import { can } from "@/lib/entitlements";
import { fullTitle, plainTitle } from "@/lib/card";
import { kalshiTitle } from "@/lib/kalshiHome";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";
import { KalshiBetLive } from "@/components/market/KalshiBetLive";
import { KalshiOver, OverNoAnswer, PolymarketOver } from "@/components/market/KalshiOver";
import { clientKey, rateLimit } from "@/lib/abuse";

/** M7: the share description in chance language: "70% chance to win, pays 1.47x". No return claim. */
const chanceToWin = (m: StoreMarket, s: Side): string => {
  const pays = betQuote(m, s).paysText;
  return `${wholePct(chanceOf(m, s).p)} chance to win${pays ? `, pays ${pays}` : ""}`;
};

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ side?: string; s?: string; sig?: string }> };

// T-44: same tier shaping as /api/markets/[id]; RT3-02: same rate limit, plus the Free row budget. cache(): the
// metadata and the page share one load (one count) per request.
const load = cache(async (id: string): Promise<MarketResponse | null> => {
  const ctx = await pageStore();
  const m = ctx.store.flagsById.get(id) ?? ctx.store.byId.get(id);
  if (!m) return null;
  await pageBudget(ctx, [m.id]);
  return liveMarketBody(ctx.store, m, ctx.tier);
});

// T-276: signed out (with accounts on), the page is a teaser: title, category, closing time, sign up. No model output.
const teaser = cache(async () => authEnabled() && !(await getUser()));

/** F13: the link preview is the public share image. A link a signed-in person shared carries `s` (side) and `sig`; the
 *  image shows the Free-banded numbers only for a valid signature, so the description says the same: the numbers line
 *  for a valid signature, the sign-up line otherwise. */
const preview = async (id: string, title: string, fallback: string, sp: { side?: string; s?: string; sig?: string }): Promise<Metadata> => {
  const side = Number(sp.s);
  // the same rule as the image: a valid signature on a flagged bet
  const facts = typeof sp.sig === "string" && Number.isInteger(side) ? await shareableFacts(id, side, sp.sig) : null;
  const signed = !!facts;
  const description = facts && (facts.mult || facts.chance)
    ? `${[facts.mult && `Pays ${facts.mult}`, facts.chance].filter(Boolean).join(" · ")}. Market analytics, not financial advice.`
    : fallback;
  const on = linkSide(sp);
  const url = `/api/og/bet/${encodeURIComponent(id)}${signed ? `?s=${side}&sig=${encodeURIComponent(sp.sig!)}` : on === null ? "" : `?side=${on}`}`;
  const images = [{ url, width: 1200, height: 630, alt: title }];
  return { title, description, openGraph: { title, description, type: "website", images }, twitter: { card: "summary_large_image", title, description, images: [url] } };
};

const pid = (raw: string): string => { try { return decodeURIComponent(raw); } catch { return raw; } };

// K2: a Kalshi bet ("kalshi:<ticker>"): server-side lookup + Kalshi's live quote. Switch off, unknown bet or signed out: no page (a 404 / the login).
const loadKalshi = cache(async (id: string) => {
  preloadKalshi();
  const ctx = await pageStore();
  if (!canBeta(ctx.me, "kalshi")) return null;
  // Free reads the Free build, like the list it came from (whole-percent chances; the paid build's exact ones stay out of the page's data)
  const store = can(ctx.tier, "exact_edge") ? ctx.store : freeView(ctx.store);
  // the full list is built after this page is sent, so the next page on this server has it
  after(async () => { await getKalshiHomeStore(store).catch(() => undefined); });
  const m = await kalshiDetail(store, id, async () => !(await rateLimit("book", clientKey(ctx.req, ctx.me.user?.id))));
  if (!m) return null;
  await pageBudget(ctx, [m.id]);   // Free: the same distinct-row budget as the Polymarket page
  return { m, openS: Math.min(m.starts_at ?? Infinity, m.closes_at) - nowFor(ctx.store) };
});

/** A Kalshi bet Kismet no longer lists (Dec 26: a 404): what Kalshi says about it, or null. */
const loadOver = cache(async (id: string) => {
  const ctx = await pageStore();
  return canBeta(ctx.me, "kalshi") && kalshiDataEnabled() ? overBet(id, async () => !(await rateLimit("book", clientKey(ctx.req, ctx.me.user?.id)))) : null;
});

/** The same for a Polymarket bet, signed out too: how a bet ended is public, and a link a friend shared is opened signed out. */
const loadPolyOver = cache(async (id: string) => polyOver(id, async () => {
  const [me, h] = await Promise.all([getMe(), headers()]);
  return !(await rateLimit("book", clientKey(new Request("http://page/", { headers: h }), me.user?.id)));
}).catch(() => null));
/** What a bet we no longer list turned into: how it ended, "no answer", or the 404. */
async function polyOverPage(id: string, side?: string) {
  const over = await loadPolyOver(id);
  if (!over) notFound();
  return over === NO_ANSWER ? <OverNoAnswer from="Polymarket" href={selfHref(id, side)} /> : <PolymarketOver bet={over} side={sideOf(side)} />;
}
const selfHref = (id: string, side?: string) => `/m/${encodeURIComponent(id)}${sideOf(side) === null ? "" : `?side=${side}`}`;
/** The side a link is about: ?side= (a bet opened or copied), or ?s= (Share). */
function linkSide(sp: { side?: string; s?: string; sig?: string }): 0 | 1 | null { return sp.sig ? sideOf(sp.s) : sideOf(sp.side) ?? sideOf(sp.s); }
const sideOf = (s?: string): 0 | 1 | null => (s === "0" ? 0 : s === "1" ? 1 : null);
const overMeta = async (id: string): Promise<Metadata> => {
  const over = await loadPolyOver(id);
  return { title: over && over !== NO_ANSWER ? over.name : "Market", robots: { index: false } };
};

const kalshiSide = (m: Market, side?: string): 0 | 1 => (side === "0" ? 0 : side === "1" ? 1 : m.best.side_index === 1 ? 1 : 0);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const kid = pid((await params).id);
  if (isKalshiId(kid)) {
    if (!canBeta(await getMe(), "kalshi")) return { title: "Market" };
    // signed out, the page below only sends them to sign up: a fresh server loaded all the bet data (4.7 s, Dec 23) for a title nobody sees
    if (await teaser()) return { title: "Kalshi bet", robots: { index: false } };
    const m = (await loadKalshi(kid).catch(() => null))?.m;   // cached: the page below reads the same one
    const over = m ? null : await loadOver(kid).catch(() => null);
    return { title: m ? kalshiTitle(m.question, m.sides[kalshiSide(m, sp.side)]!.outcome) : over && over !== NO_ANSWER ? over.names[sideOf(sp.side) ?? 0] : "Kalshi bet", robots: { index: false } };
  }
  if (await teaser()) {
    const id = (await params).id;
    const t = await marketTeaser(id).catch(() => undefined);   // undefined: no data yet, which is not a bet that is gone
    if (t === undefined) return { title: "Market" };
    return t ? preview(id, onSide(t, linkSide(sp)).title, TEASER_DESCRIPTION, sp) : overMeta(id);
  }
  let data: MarketResponse | null;
  try {
    data = await load((await params).id);
  } catch (e) {
    return e instanceof SlowDown ? { title: "Market", robots: { index: false } } : { title: "Market" };   // RT3-02: never index the slow-down state
  }
  if (!data) return overMeta((await params).id);
  const m = data.market;
  const s = m.sides[linkSide(sp) ?? m.best.side_index] ?? m.best;   // the bet the page shows, not only its game
  return preview(m.id, fullTitle(m, s), `${chanceToWin(m, s)}, based on past results. Market analytics, not financial advice.`, sp);
}

export default async function Page({ params, searchParams }: Props) {
  const [{ id: rawId }, { side }] = await Promise.all([params, searchParams]);
  const id = pid(rawId);
  if (isKalshiId(id)) {
    if (authEnabled() && !(await getUser())) redirect(`/signup?next=${encodeURIComponent(`/m/${encodeURIComponent(id)}${side === "0" || side === "1" ? `?side=${side}` : ""}`)}`);   // the side that was shared
    let km: Awaited<ReturnType<typeof loadKalshi>>;
    try {
      km = await loadKalshi(id);
    } catch (e) {
      if (e instanceof SlowDown) return <div className="mx-auto w-full max-w-[720px]"><SlowDownState /></div>;
      return <div className="mx-auto w-full max-w-[720px]"><PendingState line={pendingLine(e)} /></div>;
    }
    if (!km) {
      const over = await loadOver(id).catch(() => null);
      if (!over) notFound();
      if (over === NO_ANSWER) return <OverNoAnswer from="Kalshi" href={selfHref(id, side)} />;
      return <KalshiOver bet={over} side={sideOf(side)} />;
    }
    const sideIndex = kalshiSide(km.m, side);
    return <KalshiBetLive m={km.m} openS={km.openS} sideIndex={sideIndex} nowS={Math.floor(Date.now() / 1000)} zone={(await requestZone()) ?? undefined} />;
  }
  if (await teaser()) {
    let t: Awaited<ReturnType<typeof marketTeaser>>;
    try {
      t = await marketTeaser(id);
    } catch (e) {
      return <div className="mx-auto w-full max-w-[720px]"><PendingState line={pendingLine(e)} /></div>;   // no store yet is not a missing page
    }
    if (!t) return polyOverPage(id, side);
    const on = linkSide(await searchParams);
    return <><InviteRef /><TeaserView t={onSide(t, on)} path={`/m/${encodeURIComponent(id)}${on === null ? "" : `?side=${on}`}`} zone={await requestZone()} /></>;   // F13: ?ref=<code> remembers the sharer
  }
  let data: MarketResponse | null;
  try {
    data = await load(id);
  } catch (e) {
    if (e instanceof SlowDown) return <div className="mx-auto w-full max-w-[720px]"><SlowDownState /></div>;
    return <div className="mx-auto w-full max-w-[720px]"><PendingState line={pendingLine(e)} /></div>;   // a missing store is not a missing market
  }
  if (!data) return polyOverPage(id, side);
  const m = data.market;
  return (
    <div className="mx-auto w-full max-w-[720px]">
      <Breadcrumbs className="mb-3" items={[{ label: "Today", href: "/" }, topicCrumb(m), ...(m.event && m.event !== m.question ? [{ label: cleanEventLine(m.event), href: `/event/${encodeURIComponent(m.event_id)}` }] : []), { label: plainTitle(m, m.sides[side === "0" ? 0 : side === "1" ? 1 : m.best.side_index] ?? m.best) }]} />
      {/* no <Suspense>: see app/check/page.tsx */}
      <MarketDetailPage id={id} side={side === "0" ? 0 : side === "1" ? 1 : undefined} initial={data} reserve={await actionReserve()} />
    </div>
  );
}
