// Cold first byte of a signed-out /m/<id> (T-hydr3). The page needs a market's title, category, close time and price and
// nothing else, but the full store is ~35 MB parsed and indexed (and, for Free, again for the delay's *-prev copies). The
// engine writes teasers.json after each scan (engine/precompute.py teasers_file; ops/upload.py rotates it to -prev / -prev2
// with the scan, like top.json): {"meta": {"scanned_at"}, "rows": {id: [question, event, category, closes_at, price,
// price_outcome, event_id]}}, a few hundred KB gzipped. Missing, malformed, stale or empty = undefined, and the caller
// falls back to the store. A good file without the id = null: the file has every market of the scan, so the store doesn't have it either
// (a link to a finished bet took 10.9 s to say so on a cold instance, Dec 23). Same Free delay rule as getStoreFor: the newest copy at least the delay old. Server only.
import "server-only";
import { after } from "next/server";
import { DATA_SOURCE } from "@/lib/config";
import { getSettings } from "@/lib/settings";
import { delayMin } from "@/lib/settings-core";
import { readSource, sourceChain } from "./store";
import { getCounts } from "./top";

/** Small files, re-read often so a fresh upload shows within a minute. */
const TTL_MS = 60_000;
/** A teasers.json this much older than now is from a publisher that stopped writing it (DATA_CLOCK=scan: never). */
const MAX_AGE_S = 3600;

export type TeaserRow = [question: string | null, event: string | null, category: string | null, closes_at: number | null, price: number | null, outcome: string | null, event_id?: string | null];
export interface TeaserFile { meta: { scanned_at: number }; rows: Record<string, TeaserRow> }
/** The parts of a Teaser this file can fill (lib/teaser.ts adds the label and event cleanup, shared with the store path). */
export interface IndexedTeaser { id: string; question: string; event: string; category: string; closes_at: number | null; price: number | null; price_outcome: string | undefined }

/** `rechecked`: the counts.json scanned_at this file was already re-read against (the stale-guard's one re-read per scan; kept across TTL refreshes). */
type Entry = { at: number; value: TeaserFile | undefined; inflight?: Promise<TeaserFile | undefined>; freshInflight?: Promise<TeaserFile | undefined>; rechecked?: number };
const g = globalThis as unknown as { __meTeasers?: Map<string, Entry>; __meTeaserAnswer?: { at: number; file: TeaserFile } };
const cache = (g.__meTeasers ??= new Map());
export const _resetTeaserIndex = () => cache.clear();

const valid = (f: unknown): f is TeaserFile =>
  !!f && typeof f === "object" && typeof (f as TeaserFile).meta?.scanned_at === "number" && !!(f as TeaserFile).rows && typeof (f as TeaserFile).rows === "object";

function load(name: string, fresh = false, forScan?: number): Promise<TeaserFile | undefined> {
  const hit = cache.get(name);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit.value);
  if (!fresh && hit?.inflight) return hit.inflight;
  if (fresh && hit?.freshInflight) return hit.freshInflight;   // concurrent re-reads share one read
  const inflight = readSource(name, sourceChain(DATA_SOURCE))
    .then((text) => { const f = text === undefined ? undefined : JSON.parse(text); return valid(f) ? f : undefined; })
    .catch((e) => { console.warn(`[teasers] ${name} unreadable: ${(e as Error).message}`); return undefined; })
    .then((value) => { cache.set(name, { at: Date.now(), value, rechecked: fresh ? forScan : cache.get(name)?.rechecked }); return value; });
  cache.set(name, { at: hit?.at ?? 0, value: hit?.value, rechecked: hit?.rechecked, ...(fresh ? { inflight: hit?.inflight, freshInflight: inflight } : { inflight, freshInflight: hit?.freshInflight }) });
  return inflight;
}

/** The newest copy Free may see; undefined = none usable (the caller uses the store).
 *  `nowMs`/`liveClock` are for tests: with DATA_CLOCK=scan (fixtures) a file is never "stale". */
async function readFreeFile(nowMs: number, liveClock: boolean): Promise<TeaserFile | undefined> {
  const [first, counts] = await Promise.all([load("teasers.json"), getCounts(), getSettings()]);   // getSettings: the Free delay
  let newest = first;
  if (!newest) return undefined;
  // The publisher never deletes bucket objects: when a scan's precompute failed for this file only, the previous scan's
  // teasers.json stays next to the new counts.json. A copy older than the counts of the same newest scan is that leftover
  // (its -prev copies are older still): use the store instead. But after a NORMAL scan the same is true of a copy cached before
  // it (counts' cache expires after 30 s, this one after 60 s): read the file once more, bypassing the cache, and only then give
  // up. No counts file = nothing to compare with.
  // The re-read happens at most once per counts scan (entry.rechecked): a real leftover must not turn every request into a bucket read.
  if (counts && newest.meta.scanned_at < counts.scanned_at) {
    if (cache.get("teasers.json")?.rechecked === counts.scanned_at) return undefined;
    newest = await load("teasers.json", true, counts.scanned_at);
    if (!newest || newest.meta.scanned_at < counts.scanned_at) return undefined;
  }
  if (liveClock && nowMs / 1000 - newest.meta.scanned_at > MAX_AGE_S) return undefined;
  const cutoff = nowMs / 1000 - delayMin("free") * 60;
  let file = newest.meta.scanned_at <= cutoff ? newest : undefined;
  if (!file) {
    const [prev, prev2] = await Promise.all([load("teasers-prev.json"), load("teasers-prev2.json")]);
    file = [prev, prev2].filter((c): c is TeaserFile => !!c && c.meta.scanned_at <= cutoff).sort((a, b) => b.meta.scanned_at - a.meta.scanned_at)[0];
  }
  g.__meTeaserAnswer = file && { at: nowMs, file };
  return file;
}

/** How long the last answer may still be given while the next is read after the response. */
const REUSE_MS = 5 * 60_000;

/** The copy readFreeFile picked last, without waiting for the bucket (Dec 23: the first event link after a quiet minute took 0.7-0.8 s, the next 0.14-0.3).
 *  Free is at least 15 minutes behind anyway. It re-reads after the response, so it needs a request (elsewhere: undefined, the caller waits),
 *  and it is dropped by the revalidate route's reset, past the age limit, and when the Free delay was raised. */
function heldFile(nowMs: number, liveClock: boolean): TeaserFile | undefined {
  const held = g.__meTeaserAnswer;
  if (!held || !cache.has("teasers.json") || nowMs - held.at >= REUSE_MS) return undefined;
  const age = nowMs / 1000 - held.file.meta.scanned_at;
  if ((liveClock && age > MAX_AGE_S) || age < delayMin("free") * 60) return undefined;
  try { after(() => readFreeFile(Date.now(), liveClock).then(() => undefined, () => undefined)); } catch { return undefined; }
  return held.file;
}

/** `lookup` in the held copy; a miss there (undefined or null: perhaps a newer scan has it) asks the bucket. */
async function answer<T>(nowMs: number, liveClock: boolean, lookup: (f: TeaserFile) => T | null | undefined): Promise<T | null | undefined> {
  const held = heldFile(nowMs, liveClock);
  const quick = held && lookup(held);
  if (quick) return quick;
  const file = await readFreeFile(nowMs, liveClock);
  return file && lookup(file);
}

/** The compact row for market `id`; null = that scan has no such market; undefined = can't tell (the caller uses the store). */
export const indexedMarketTeaser = (id: string, nowMs = Date.now(), liveClock = process.env.DATA_CLOCK !== "scan"): Promise<IndexedTeaser | null | undefined> =>
  answer(nowMs, liveClock, (file) => marketIn(file, id));

function marketIn(file: TeaserFile, id: string): IndexedTeaser | null | undefined {
  if (!Object.hasOwn(file.rows, id)) return Object.keys(file.rows).length ? null : undefined;   // an empty file is a broken one
  const row = file.rows[id];
  if (!Array.isArray(row) || typeof row[0] !== "string") return undefined;
  return { id, question: row[0], event: typeof row[1] === "string" ? row[1] : "", category: typeof row[2] === "string" ? row[2] : "", closes_at: typeof row[3] === "number" ? row[3] : null,
    price: typeof row[4] === "number" ? row[4] : null, price_outcome: typeof row[5] === "string" ? row[5] : undefined };
}

/** The parts of an event's Teaser this file can fill. */
export interface IndexedEvent { event: string; category: string; closes_at: number | null; markets: number }

/** Event id -> its rows, built once per file. undefined = a row names no event (a publisher from before event ids), so nothing can be said. */
const byEvent = new WeakMap<TeaserFile, Map<string, TeaserRow[]> | undefined>();
function eventsOf(file: TeaserFile): Map<string, TeaserRow[]> | undefined {
  if (byEvent.has(file)) return byEvent.get(file);
  let map: Map<string, TeaserRow[]> | undefined = new Map();
  for (const row of Object.values(file.rows)) {
    const id = Array.isArray(row) ? row[6] : undefined;
    if (typeof id !== "string") { map = undefined; break; }
    const rows = map.get(id);
    if (rows) rows.push(row); else map.set(id, [row]);
  }
  if (!map?.size) map = undefined;   // an empty file is a broken one
  byEvent.set(file, map);
  return map;
}

/** Event `id` from the same file, with the same answers: null = that scan has no such event; undefined = can't tell. */
export const indexedEventTeaser = (id: string, nowMs = Date.now(), liveClock = process.env.DATA_CLOCK !== "scan"): Promise<IndexedEvent | null | undefined> =>
  answer(nowMs, liveClock, (file) => eventIn(file, id));

function eventIn(file: TeaserFile, id: string): IndexedEvent | null | undefined {
  const events = eventsOf(file);
  if (!events) return undefined;
  const rows = events.get(id);
  if (!rows) return null;
  const [, event, category] = rows[0]!;
  if (typeof event !== "string") return undefined;
  const closes = rows.map((r) => r[3]).filter((t): t is number => typeof t === "number");
  return { event, category: typeof category === "string" ? category : "", closes_at: closes.length ? Math.min(...closes) : null, markets: rows.length };
}
