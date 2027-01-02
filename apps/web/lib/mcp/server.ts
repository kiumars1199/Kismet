// Kismet MCP server (T-280): five read-only tools over the same data, gates and wording as the site.
// Plans (docs/01 § Tiers, lib/connector-plan.ts): Premium no daily cap (60 calls a minute), Pro 3 calls a day, Free none. Gating runs per
// tools/call, not per HTTP request: initialize and tools/list are separate requests and stay open to any valid token.
// No personalized picks (CLAUDE.md rule 4): every verdict is the public one; my_list is the user's own saved order.
import { isKalshiId, kalshiDetail } from "@/lib/data/kalshi-detail";
import { liveQuotes, liveQuotesOn } from "@/lib/data/kalshi-live";
import { kalshiDetailFigures, kalshiGapLine } from "@/lib/kalshiChance";
import { isKalshiBet, kalshiHomeDefault, kalshiStakePays, kalshiTickerOf, kalshiTitle } from "@/lib/kalshiHome";
import { BY_CHANCE } from "@/lib/ice-home";
import { STAKE } from "@/lib/card";
import { isPaused } from "@/lib/account/pause";
import "server-only";
import "@/lib/zod-jitless";
import { z } from "zod";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { DISCLAIMER } from "@/components/shell/Footer";
import { getMeForUser, supabaseAdmin, type Me, type SessionUser } from "@/lib/auth/server";
import { rateLimit, RULES } from "@/lib/abuse";
import { canBeta } from "@/lib/beta";
import { can } from "@/lib/entitlements";
import { getStoreFor, type Store } from "@/lib/data/store";
import { kalshiListBody, listBody, liveMarketBody } from "@/lib/data/respond";
import { chosenResult } from "@/lib/data/model";
import { nowFor } from "@/lib/filters/apply";
import { BEST_BETS_VERDICTS, FilterState } from "@/lib/filters/state";
import { Category } from "@/lib/schemas";
import { winsPhrase, basis, betLine, closesLine, timeIsStart, edge, formatCount, money, pct, price, ret, testedLine } from "@/lib/format";
import { betFigures, RETURN_LABEL_LONG, sideRecord } from "@/lib/betFigures";
import { BACKTEST_CAVEAT, HIT_RATE_VS_PROFIT, evenNote, liveBase, oldRule, siteProof } from "@/lib/proof";
import { loadLiveBands } from "@/lib/liveBands";
import { PAYS_READ_TEXT, fmtRecord, paysRows, recordRows, tiles } from "@/lib/trackRecord";
import { siteUrl } from "@/lib/site";
import type { MarketsResponse } from "@/lib/api";
import type { Market, Side, StoreMarket } from "@/lib/types";
import { userOf } from "./auth";
import { CONNECTOR_PLANS_LINE, connectorAllowance } from "@/lib/connector-plan";

export const MAX_LIMIT = 25;
const LEVEL: Record<string, string> = { all: "all markets", cat: "category", niche: "niche", nmt: "niche + type" };   // as lib/format basis()
export const PRO_DAILY = RULES.mcp_pro_daily.limit;
const pricing = () => `${siteUrl()}/pricing`;

export const FREE_REFUSAL = () =>
  `Using Kismet in Claude, ChatGPT or Cursor is not on the Free plan. ${CONNECTOR_PLANS_LINE.replace(" Not on Free.", "")} ` +
  `Upgrade at ${pricing()} and then ask again.`;
export const PRO_USED_UP = () =>
  `You've used today's Kismet calls: Pro includes ${PRO_DAILY} a day in AI assistants (a rolling 24 hours). ` +
  `Premium: ${connectorAllowance("premium")}. Upgrade at ${pricing()}, or use the site in the meantime: ${siteUrl()}.`;

/** Every tool answer ends with the site disclaimer (CLAUDE.md rule 5). */
const done = (lines: (string | null | undefined | false)[], isError = false): CallToolResult => ({
  content: [{ type: "text", text: [...lines.filter((l): l is string => typeof l === "string"), "", DISCLAIMER].join("\n") }],
  ...(isError ? { isError: true } : {}),
});
const refuse = (text: string) => done([text], true);

/** Any JSON-RPC reply (or batch) whose result is a tool result gets the disclaimer if it lacks one. */
export function withDisclaimer(body: unknown): unknown {
  if (Array.isArray(body)) return body.map(withDisclaimer);
  const r = (body as { result?: { content?: unknown } } | null)?.result;
  if (!r || !Array.isArray(r.content)) return body;
  const has = r.content.some((c: { type?: string; text?: string }) => c?.type === "text" && c.text?.includes(DISCLAIMER));
  if (!has) r.content.push({ type: "text", text: DISCLAIMER });
  return body;
}

/** The plan gate for one tool call: the caller's plan from the same rule as the site (getMe), then the call quota. */
async function gate(user: SessionUser | null): Promise<{ me: Me } | { refused: CallToolResult }> {
  if (!user) return { refused: refuse("Sign in again: this connection has no Kismet account.") };
  let me: Me;
  try {
    me = await getMeForUser(user);
  } catch (e) {
    console.error("[mcp] plan lookup failed", e instanceof Error ? e.message : e);
    return { refused: refuse("Couldn't check your plan just now. Try again in a minute.") };
  }
  if (isPaused(me.paused_until)) return { refused: refuse("This Kismet account is paused. It resumes on " + new Date(me.paused_until!).toUTCString() + ".") };
  if (!can(me.tier, "live_data")) return { refused: refuse(FREE_REFUSAL()) };
  const key = `u:${user.id}`;
  if (me.tier === "premium") {
    const limited = await rateLimit("mcp_premium", key);
    if (limited) return { refused: refuse(`Too many calls: Premium allows ${RULES.mcp_premium.limit} a minute. Try again in ${limited.headers.get("Retry-After") ?? "60"} seconds.`) };
  } else {
    const limited = await rateLimit("mcp_pro_daily", key);
    if (limited) return { refused: refuse(PRO_USED_UP()) };
  }
  return { me };
}

/** Runs a tool body behind the gate; a data failure is an error result, never a crash. */
const gated = <A,>(fn: (args: A, me: Me, store: Store) => Promise<CallToolResult>) =>
  async (args: A, ctx: { http?: { authInfo?: Parameters<typeof userOf>[0] } }): Promise<CallToolResult> => {
    const g = await gate(userOf(ctx.http?.authInfo));
    if ("refused" in g) return g.refused;
    const { me } = g;
    let store: Store;
    try {
      store = await getStoreFor(me.tier);
    } catch (e) {
      console.error("[mcp] store load failed", e instanceof Error ? e.message : e);
      return refuse("Kismet's data is temporarily unavailable. Try again shortly.");
    }
    return fn(args, me, store);
  };

/** Kalshi's live prices, on the same per-person limit as the site's lists; past it the last read price is used and says its age. */
const mayAskKalshi = (me: Me) => async () => !(await rateLimit("book", `u:${me.user!.id}`));

const marketUrl = (m: Pick<StoreMarket, "id">) => `${siteUrl()}/m/${encodeURIComponent(m.id)}`;

/** Where to bet: Kalshi when the site shows it (lib/beta.ts: KALSHI_DATA_PERMISSION=true). */
const venue = (m: StoreMarket, me: Me) =>
  m.kalshi_ticker && canBeta(me, "kalshi") ? `Kalshi (${m.kalshi_ticker})` : `Polymarket ${m.url}`;

/** One market side, with its basis one line away (CLAUDE.md rule 3). */
export function sideLines(m: StoreMarket, s: Side, now: number, n?: number): string[] {
  const f = betFigures(s, { market: m });   // T-289/QA-B: the same price, payout and return as the site's cards and drawer ($10 stake)
  const verdict = m.execution?.verdict;
  return [
    `${n ? `${n}. ` : ""}${m.question}`,
    `   ${betLine(s)} · ${f.feeLine} · ${winsPhrase(f.wins)} (${f.winPct}, model) · ${f.verdict.text.toLowerCase()} (${f.pts}) · ${f.ret.text} ${RETURN_LABEL_LONG}`,
    `   ${verdict ? `Price check: ${verdict}` : "Not flagged"}${f.record ? ` · ${f.record}` : ""} · ${closesLine(m.closes_at, now)} · ${m.category}`,
    `   Basis: ${basis(m, s)}`,
    `   ${marketUrl(m)}`,
  ];
}

/** One side of a Kalshi bet, as its card and page say it: where the chance comes from, the payout after the fee, no value or return claim. */
function kalshiLines(m: Market, s: Side, now: number, n?: number): string[] {
  const f = kalshiDetailFigures(m, s, now / 1000);
  const gap = kalshiGapLine(m, s);   // a price nobody buys at is no chance: an assistant would pass it on as one (Jan 1)
  const over = (m.starts_at != null && m.starts_at * 1000 <= now) || m.closes_at * 1000 <= now;
  return [
    `${n ? `${n}. ` : ""}${kalshiTitle(m.question, s.outcome)}`,
    `   ${f.chance}${f.priced ? ` · pays ${f.pays} after the fee ($${STAKE} → ${kalshiStakePays(s.ask, STAKE, m.fee_mult)})` : ""} · ${closesLine(m.closes_at, now, false, timeIsStart(m))} · ${m.category}`,
    ...(over ? ["   It can't be bet on any more here: Kismet lists bets before they start or close only."] : []),
    `   Basis: ${s.fair ? `the chance is what sharp sportsbooks give the same bet (${s.fair.books} ${s.fair.books === 1 ? "book" : "books"}), after taking out their margin` : !f.priced ? "no price, so no chance" : gap ? "Kalshi's own price, which is not a chance here" : "the chance is Kalshi's own price; no sportsbook line was matched"}. Not a Kismet estimate.${gap ? ` ${gap}` : ""}${f.age ? ` ${f.age}.` : ""}`,
    `   ${siteUrl()}/m/${encodeURIComponent(m.id)}?side=${s.side_index}`,
  ];
}

/** A row of any list: a Kalshi bet in Kalshi's words, any other as before. */
const rowLines = (m: StoreMarket, s: Side, now: number, n?: number) => (isKalshiBet(m) ? kalshiLines(m, s, now, n) : sideLines(m, s, now, n));

function pageLines(body: MarketsResponse, what: string, now: number): string[] {
  if (!body.rows.length) return [`No ${what} match these filters right now.`];
  const first = (body.page - 1) * body.page_size;
  return [
    `${formatCount(body.total)} ${body.total === 1 ? `${what.replace(/s$/, "")} matches` : `${what} match`}; showing ${first + 1}–${first + body.rows.length} (page ${body.page} of ${Math.max(1, body.pages)}).`,
    ...(body.search?.relaxed ? [body.search.relaxed] : []),
    "",
    ...body.rows.flatMap((r, i) => [...rowLines(r.market, r.side, now, first + i + 1), ""]),
  ];
}

const clamp = (n: number | undefined, d = 10) => Math.max(1, Math.min(MAX_LIMIT, Math.floor(n ?? d)));
const LIMIT = z.number().int().min(1).optional().describe(`How many results (default 10, at most ${MAX_LIMIT}; larger values are cut to ${MAX_LIMIT}).`);
const PAGE = z.number().int().min(1).max(1000).optional().describe("Page number, from 1.");
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const BestBetsInput = z.object({
  site: z.enum(["kalshi", "polymarket"]).optional().describe('Which site\'s bets. Default "kalshi", as on Kismet\'s Today page: open bets, who wins each game first, then the rest, most likely first.'),
  categories: z.array(Category).max(9).optional().describe("Only these categories."),
  pays_min: z.number().min(1).max(1000).optional().describe("Minimum payout per $1 (1 ÷ price), e.g. 2 for 2x."),
  pays_max: z.number().min(1).max(1000).optional().describe("Maximum payout per $1 (exclusive)."),
  tier: z.enum(["best", "edge", "all"]).optional().describe('Polymarket only (asking for one means Polymarket). "best" = Best bets (default), "edge" = more bets with a smaller sample, "all" = both.'),
  closing_within_hours: z.number().positive().max(24 * 90).optional().describe("Only markets closing within this many hours."),
  limit: LIMIT,
  page: PAGE,
});

/** best_bets → Today's own list. Dec 29: it still said "same list as" the site's home over Polymarket's bets, long after that page had moved to
 *  Kalshi's. site "polymarket", a tier, or no Kalshi data: the /api/flags body for the same filters (price check "worth it" or "thin"). */
export async function bestBets(args: z.infer<typeof BestBetsInput>, me: Me, store: Store): Promise<CallToolResult> {
  const kalshi = canBeta(me, "kalshi") && (args.site ? args.site === "kalshi" : !args.tier && kalshiHomeDefault());
  if (kalshi) {
    const f = FilterState.parse({
      view: "flags", venue: "kalshi", strict_tier: true, sort: BY_CHANCE, group_by_event: false, categories: args.categories,
      pays_min: args.pays_min, pays_max: args.pays_max, closes_within_h: args.closing_within_hours, page: args.page ?? 1, page_size: clamp(args.limit),
    });
    const body = await kalshiListBody(store, f, me.tier, `u:${me.user!.id}`, mayAskKalshi(me));
    if (body === null) return refuse("That page is past the last page.");
    if (body) return done([`Open Kalshi bets on Kismet, who wins each game first, then the rest, most likely first (the list on ${siteUrl()}/, same for everyone). A likely bet pays little and can still lose.`, "", ...pageLines(body, "bets", nowFor(store) * 1000)]);
  }
  if (args.site === "kalshi") return refuse("Kismet has no Kalshi bets to show right now. Try again in a few minutes.");
  const f = FilterState.parse({
    view: "flags", verdicts: BEST_BETS_VERDICTS, group_by_event: false,
    tier: args.tier ?? "best", categories: args.categories, pays_min: args.pays_min, pays_max: args.pays_max,
    closes_within_h: args.closing_within_hours, page: args.page ?? 1, page_size: clamp(args.limit),
  });
  const body = await listBody(store, f, me.tier, `u:${me.user!.id}`);
  if (!body) return refuse("That page is past the last page.");
  return done([`Best bets on Polymarket (same for everyone):`, "", ...pageLines(body, "bets", nowFor(store) * 1000)]);
}

const SearchInput = z.object({
  query: z.string().min(1).max(120).describe('Words to search for, e.g. "lakers tonight" or "bitcoin above 100k".'),
  only_flagged: z.boolean().optional().describe("Only markets with a Kismet flag (priced below the model's win chance)."),
  limit: LIMIT,
  page: PAGE,
});

export async function searchMarkets(args: z.infer<typeof SearchInput>, me: Me, store: Store): Promise<CallToolResult> {
  const f = FilterState.parse({
    q: args.query, view: args.only_flagged ? "flags" : "markets", tier: "all", group_by_event: false,
    page: args.page ?? 1, page_size: clamp(args.limit),
  });
  // Kalshi first, as on the site. Its bets carry no flag, so "only flagged" is Polymarket's alone.
  const [body, kalshi] = await Promise.all([
    listBody(store, f, me.tier, `u:${me.user!.id}`),
    !args.only_flagged && canBeta(me, "kalshi")
      ? kalshiListBody(store, { ...f, view: "flags", venue: "kalshi", strict_tier: true, sort: BY_CHANCE }, me.tier, `u:${me.user!.id}`, mayAskKalshi(me)).catch(() => undefined) : undefined,
  ]);
  const now = nowFor(store) * 1000;
  if (kalshi?.rows.length)
    return done([`Kalshi bets matching "${args.query}", in the order Kismet's search lists them:`, "", ...pageLines(kalshi, "Kalshi bets", now), ...(body?.rows.length ? [`Polymarket markets matching "${args.query}":`, "", ...pageLines(body, "markets", now)] : [])]);
  if (!body) return refuse("That page is past the last page.");
  return done([`Markets matching "${args.query}":`, "", ...pageLines(body, "markets", now)]);
}

const GetMarketInput = z.object({
  market_id: z.string().min(1).max(100).describe("A bet's id or its Kismet link, from best_bets, search_markets or my_list (Kalshi ids start with \"kalshi:\")."),
});

export async function getMarket(args: z.infer<typeof GetMarketInput>, me: Me, store: Store): Promise<CallToolResult> {
  const raw = args.market_id.trim().replace(/^.*\/m\//, "").replace(/#.*$/, "");
  let id = raw.replace(/\?.*$/, "");
  try { id = decodeURIComponent(id); } catch { /* as typed */ }   // a Kalshi bet's link says kalshi%3A…
  if (isKalshiId(id) && canBeta(me, "kalshi")) {
    const k = await kalshiDetail(store, id, mayAskKalshi(me));
    if (!k) return refuse(`Kismet doesn't list the Kalshi bet "${id}" right now. It may be over. Use search_markets to find another.`);
    const side = /[?&]side=([01])(?!\d)/.exec(raw)?.[1], s = k.sides[side ? (Number(side) as 0 | 1) : k.best.side_index]!, now = nowFor(store) * 1000;
    return done([`Bet: ${k.question}`, "", ...kalshiLines(k, s, now), "", "The other side:", ...kalshiLines(k, k.sides[s.side_index === 0 ? 1 : 0]!, now), "", "Prices from Kalshi. A price can move before a bet is placed."]);
  }
  const m = store.flagsById.get(id) ?? store.byId.get(id);
  if (!m) return refuse(`No market with id "${id}". Use search_markets to find one.`);
  const body = await liveMarketBody(store, m, me.tier);
  const mk = body.market, s = mk.best, x = mk.execution;
  const tested = testedLine(body.backtest ?? undefined, `Bets in ${mk.category}`);
  return done([
    mk.question,
    `Event: ${mk.event}`,
    "",
    ...sideLines(mk, s, nowFor(store) * 1000).slice(1).map((l) => l.trimStart()),
    `Other side: ${mk.sides.filter((o) => o.side_index !== s.side_index).map((o) => `${o.outcome} at ${price(o.ask)}, win chance ${pct(o.win_prob)}`).join("") || "—"}`,
    "",
    x ? "Price check (cost of crossing the spread, after the fee):" : "Price check: not run (this market isn't flagged).",
    ...(x ? [
      `  Verdict: ${x.verdict}${x.warning ? ` (${x.warning})` : ""}`,
      `  Best ask ${price(x.best_ask)} · best bid ${price(x.best_bid)} · spread cost ${price(x.spread_cost)} · fee ${price(x.fee_at_ask)} a share`,
      `  Edge after costs ${price(x.net_edge)} a share${typeof x.capacity_usd === "number" ? ` · about ${money(x.capacity_usd)} can be bought before the edge drops under the minimum` : ""}`,
    ] : []),
    "",
    `Model level: ${LEVEL[s.model_level] ?? s.model_level} · sample: ${formatCount(s.model_neff)} effective past bets, ${formatCount(s.model_events)} events${sideRecord(s) ? ` (${sideRecord(s)})` : ""}`,
    `Backtest basis: for all ${mk.category} best bets, not this bet's ${RETURN_LABEL_LONG}: ${tested ?? BACKTEST_CAVEAT}${body.backtest ? ` · ${fmtRecord(body.backtest).bets} bets tested` : ""}`,
    ...(body.proof ? [`Live record (the real one): ${body.proof.live}`] : []),
    body.price_at ? `Live price read ${Math.max(0, Math.round((Date.now() - body.price_at) / 1000))}s ago.` : `Scan price from ${new Date(store.meta.scanned_at * 1000).toISOString()}.`,
    `Bet on: ${venue(mk, me)}`,
    marketUrl(mk),
  ]);
}

export async function trackRecord(_args: unknown, _me: Me, store: Store): Promise<CallToolResult> {
  const b = store.backtest, r = chosenResult(b);
  const ledger = store.ledgerSummary;
  const once = liveBase(ledger);   // QA-A #49: each bet once, like /status and /results
  const bands = await loadLiveBands();
  return done([
    // T-hon1: the live record leads, and it is the real one. The backtest follows with its caveat.
    "Kismet's live record (every best bet logged when shown, graded at the asking price plus the fee, each bet once):",
    ...((p) => [`  ${p.live}`, `  Basis: ${p.help}`])(siteProof({ backtest: b, ledger, since: store.ledgerSince })),
    ...(once && once.graded ? [`  Settled so far: ${formatCount(once.wins)} won, ${formatCount(once.losses)} lost${typeof once.avg_pnl === "number" ? `, ${edge(once.avg_pnl)} average profit per $1 share` : ""}.`] : []),
    ...(bands?.bands.length ? ["  By the rating we showed (points of win chance over the price):",
      ...bands.bands.map((x) => `    ${x.label}: ${formatCount(x.bets)} bets, predicted ${pct(x.predicted)}, won ${pct(x.won)}, ${edge(x.perBet)} per $1 share`)] : []),
    `  ${HIT_RATE_VS_PROFIT}`,
    "",
    // T-hon1: while the backtest is the old rule (no `tradable.of`) nothing validates, so none of its returns is printed
    ...(oldRule(b)
      ? [`${BACKTEST_CAVEAT} Our backtest was run under the old rule, so we show none of its returns until a new run holds up.`, ""]
      : [
        `${BACKTEST_CAVEAT} Backtest (each week judged only on what came before):`,
        ...(evenNote(b) ? [`  ${evenNote(b)}`] : []),   // Nov 21: which history the figures come from
        ...tiles(b).map((t) => `  ${t.label}: ${t.text} (every bet, no filter: ${t.baseline})`),
        "",
        "By payout (1 ÷ price):",
        ...paysRows(r).filter((p) => p.main).map((p) => `  ${p.key}: ${PAYS_READ_TEXT[p.read]} (${fmtRecord(p.main).bets} bets, ${ret(p.main!.roi_pct)})`),
        "",
        "By category:",
        ...recordRows(r?.by_category).slice(0, 9).map((c) => `  ${c.key}: ${c.f.bets} bets, won ${c.f.won}, ${c.f.ret} return`),
        "",
      ]),
    `Full charts: ${siteUrl()}/results`,
  ]);
}

/** A saved bet that is gone, in the words kept when it was saved (components/watch/WatchStar.tsx). It was named only by its id: "Market kalshi:KXNBAGAME-26DEC22… :
 *  no longer in the scan" (Jan 2). */
function goneLine(w: { market_id: string; snapshot?: unknown }): string {
  const k = w.snapshot as { question?: unknown; outcome?: unknown } | null | undefined;
  const q = typeof k?.question === "string" ? k.question : "", o = typeof k?.outcome === "string" ? k.outcome : "";
  const name = !q ? `Market ${w.market_id}` : !o ? q : isKalshiId(w.market_id) ? kalshiTitle(q, o) : `${q}: ${o}`;
  return `${name} · no longer listed (it is over or was removed).`;
}

const ListInput = z.object({ limit: LIMIT, page: PAGE });

/** The user's saved markets in the order they saved them (as /watchlist lists them), each with the public verdict.
 *  Never re-ranked by return, edge or anything else: no personalized picks (CLAUDE.md rule 4). */
export async function myList(args: z.infer<typeof ListInput>, me: Me, store: Store): Promise<CallToolResult> {
  const size = clamp(args.limit), page = args.page ?? 1;
  const { data, error } = await supabaseAdmin()
    .from("watchlist").select("market_id, side_index, created_at, snapshot")
    .eq("user_id", me.user!.id)
    .order("created_at", { ascending: true })
    .range((page - 1) * size, page * size - 1);
  if (error) {
    console.error("[mcp] watchlist read failed", error.message);
    return refuse("Couldn't read your list just now. Try again in a minute.");
  }
  const rows = (data ?? []) as { market_id: string; side_index: number | null; snapshot?: unknown }[];
  if (!rows.length) return done([page > 1 ? "No more saved markets." : `Your list is empty. Save markets on ${siteUrl()} to see them here.`]);
  const t = nowFor(store);
  // As the site's My list asks (/api/markets/some): Kalshi once for all of them, then each bet reads that answer, so prices are Kalshi's live ones and a game
  // that has started still has its name. The last list built was read instead: prices minutes old, started games "no longer in the scan" (Jan 2).
  const ids = canBeta(me, "kalshi") ? [...new Set(rows.map((w) => w.market_id).filter(isKalshiId))] : [];
  if (ids.length && liveQuotesOn()) await liveQuotes(ids.map((id) => kalshiTickerOf({ id })), { allow: mayAskKalshi(me) }).catch(() => undefined);
  const ks = new Map(await Promise.all(ids.map(async (id) => [id, await kalshiDetail(store, id, async () => false).catch(() => null)] as const)));
  return done([
    `Your saved markets, in the order you saved them (page ${page}). Verdicts are Kismet's public ones, the same for everyone:`,
    "",
    ...rows.flatMap((w, i) => {
      const m = store.flagsById.get(w.market_id) ?? store.byId.get(w.market_id);
      const n = (page - 1) * size + i + 1;
      const k = ks.get(w.market_id);
      if (k) {   // a saved Kalshi bet: Kalshi's own price and payout, no model claim
        return [...kalshiLines(k, k.sides[w.side_index === 1 ? 1 : w.side_index === 0 ? 0 : k.best.side_index]!, t * 1000, n), ""];
      }
      if (!m) return [`${n}. ${goneLine(w)}`, ""];
      const s = m.sides.find((x) => x.side_index === w.side_index) ?? m.best;
      return [...sideLines(m, s, t * 1000, n), ""];
    }),
  ]);
}

/** One server per request (stateless). Every tool is read-only: nothing places, changes or ranks anything. */
export function buildServer(): McpServer {
  const server = new McpServer(
    { name: "kismet", title: "Kismet", version: "1.0.0", websiteUrl: siteUrl() },
    {
      instructions:
        "Kismet lists open Kalshi bets by their chance to win, says where each chance comes from and what a bet pays after the fee. " +
        "On Polymarket it also marks bets priced below its own estimate, after the fee and the spread. Results are market analytics based on past results, the same for every user, never advice. " +
        "Quote the basis (sample size, model level, backtest record) with any number, and keep the closing disclaimer.",
    },
  );
  server.registerTool("best_bets", {
    title: "Best bets",
    description: "The bets on Kismet's Today page: open Kalshi bets, who wins each game first, then the rest, most likely first, each with its payout after the fee and where its chance comes from. site \"polymarket\": Polymarket bets priced below our model's win chance. Filters: category, payout, closing time. At most 25 per page.",
    inputSchema: BestBetsInput, annotations: { title: "Best bets", ...READ_ONLY },
  }, gated(bestBets));
  server.registerTool("search_markets", {
    title: "Search markets",
    description: "Search open Kalshi and Polymarket bets (teams, topics, assets), each with its price or chance, payout and basis.",
    inputSchema: SearchInput, annotations: { title: "Search markets", ...READ_ONLY },
  }, gated(searchMarkets));
  server.registerTool("get_market", {
    title: "Market details",
    description: "One bet in full. Kalshi: both sides with chance, payout after the fee and basis, at Kalshi's live price. Polymarket: verdict, price check (spread and fee), win chance, sample size, model level and the backtest record behind it.",
    inputSchema: GetMarketInput, annotations: { title: "Market details", ...READ_ONLY },
  }, gated(getMarket));
  server.registerTool("track_record", {
    title: "Track record",
    description: "How Kismet's Best bets have done live (the real record, by rating), then the backtest with its caveat.",
    inputSchema: z.object({}), annotations: { title: "Track record", ...READ_ONLY },
  }, gated(trackRecord));
  server.registerTool("my_list", {
    title: "My saved markets",
    description: "Your saved markets on Kismet in the order you saved them, each with Kismet's public verdict. Not ranked or filtered for you.",
    inputSchema: ListInput, annotations: { title: "My saved markets", ...READ_ONLY },
  }, gated(myList));
  return server;
}
