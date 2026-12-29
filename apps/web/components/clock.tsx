"use client";
// T-288: one clock and one time zone for every time on the page. The server render and the hydration render both use
// the request's zone and "now" from the root layout (lib/zone-server.ts), so they match byte for byte in any zone and
// the first paint is already local time. After hydration: the browser's own zone and the live clock. With no zone at
// all (very first request, no Vercel header) clock times render as a hidden same-width placeholder until mount, never
// as a wrong time. Relative times ("closes in 3h") only need "now", so they always render.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { ago, closesIn, closesLine, gameTime } from "@/lib/format";
import { validZone } from "@/lib/zone";
import { dateText } from "@/lib/intl";

interface Clock { zone: string | null; now: number | null }
const Ctx = createContext<Clock>({ zone: null, now: null });

const noop = () => () => {};
export const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);
let zoneAt = -Infinity, zoneNow: string | undefined;
/** The phone's zone, looked up at most once a minute: every time on the page asks for it, and the look-up is slow. */
const browserZone = () => {
  const t = performance.now();
  if (t - zoneAt < 60_000) return zoneNow;
  zoneAt = t;
  try { zoneNow = validZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? undefined; } catch { zoneNow = undefined; }
  return zoneNow;
};
const SENT_KEY = "tz-sent";
const SENT_FOR_MS = 7 * 86_400_000;
/** The zone this browser last sent to /api/tz, if that was within the week. Storage off: null, and it is sent as before. */
function zoneSent(): string | null {
  try {
    const [zone, at] = (localStorage.getItem(SENT_KEY) ?? "").split("|");
    return zone && Date.now() - Number(at) < SENT_FOR_MS ? zone : null;
  } catch { return null; }
}
function rememberZoneSent(zone: string) {
  try { localStorage.setItem(SENT_KEY, `${zone}|${Date.now()}`); } catch { /* storage off */ }
}
/** Tests: each case is a new page load. */
export const forgetBrowserZone = () => { zoneAt = -Infinity; };
/** Root layout: `zone` from the tz cookie or the Vercel header (null if neither), `saved` = the cookie's zone (null
 *  if none), `now` = the request time (ms). */
export function ClockProvider({ zone, saved, now, children }: { zone: string | null; saved: string | null; now: number; children: ReactNode }) {
  useEffect(() => {
    // Remember the browser's zone for the next server render. The server sets the cookie (httpOnly, like every
    // cookie here: the browser sets none, test/security.test.ts); asked once, and again only when the zone changes.
    // A signed-out page is the same stored page for everyone, so it never knows the cookie (`saved` is null) and sent the zone again on
    // every page a visitor opened (Dec 26). What was last sent is remembered in this browser, for a week at most: the cookie itself
    // cannot be read here, and one that was cleared is set again within that week.
    const z = browserZone();
    if (!z || z === saved) return;
    if (saved === null && zoneSent() === z) return;   // a page that knows the cookie holds another zone always sends
    void fetch("/api/tz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tz: z }) }).then((r) => { if (r.ok) rememberZoneSent(z); }, () => {});
  }, [saved]);
  return <Ctx.Provider value={{ zone, now }}>{children}</Ctx.Provider>;
}

/** "Now" in ms: the request time while hydrating (so server and client agree), the live clock after. `tickMs`
 *  re-renders on that interval. Outside a provider (tests) the server render uses the clock floored to the minute. */
export function useNow(tickMs = 0): number {
  const hydrated = useHydrated();
  const { now } = useContext(Ctx);
  const [, tick] = useState(0);
  useEffect(() => {
    tick((x) => x + 1);   // a client-side mount after hydration: refresh at once, the request time may be old
    if (!tickMs) return;
    const t = setInterval(() => tick((x) => x + 1), tickMs);
    return () => clearInterval(t);
  }, [tickMs]);
  // the live clock is the point after hydration; the hydration render uses the request time so it matches the server
  return hydrated ? Date.now() : now ?? Math.floor(Date.now() / 60_000) * 60_000;
}

/** "Now" for a line about when a bet closes. It is drawn again only when those words change, so a list of fifty bets isn't drawn again every
 *  minute. They used to stay as first drawn: "closes in 2h" was still there an hour later on a page left open (Dec 29). */
function useCloseNow(at: number | null | undefined): number {
  const now = useNow();
  const [, tick] = useState(0);
  const shown = closesLine(at, now);
  useEffect(() => {
    if (at == null) return;
    const t = setInterval(() => { if (closesLine(at, Date.now()) !== shown) tick((x) => x + 1); }, 30_000);
    return () => clearInterval(t);
  }, [at, shown]);
  return now;
}

/** The zone to format clock times in: the request's while hydrating (null = unknown), the browser's after. */
export function useZone(): { zone: string | undefined; known: boolean } {
  const hydrated = useHydrated();
  const { zone } = useContext(Ctx);
  if (hydrated) return { zone: browserZone(), known: true };
  return { zone: zone ?? undefined, known: zone !== null };
}

/** A clock time that isn't known yet: same text shape (so the same width), hidden from sight and screen readers. */
export const Pending = ({ text }: { text: string }) => <span aria-hidden="true" className="invisible" data-time-pending="">{text}</span>;

/** Close time on cards and the market page: game time in the user's zone, "closes in …" from one clock. */
export function useWhen(closesAt: number | null | undefined) {
  const now = useCloseNow(closesAt);
  const { zone, known } = useZone();
  const game = gameTime(closesAt, now, known ? zone : "UTC");
  return {
    game: known ? <span data-game="">{game}</span> : <Pending text={game} />,
    closes: closesLine(closesAt, now),
    Closes: closesLine(closesAt, now, true),
    full: known && closesAt != null ? fullTime(closesAt, zone) : undefined,
  };
}

/** "Nov 20, 2026, 3:04 PM EST" in `zone` (local when undefined). */
export const fullTime = (unix: number, zone: string | undefined) =>
  dateText(new Date(unix * 1000), { dateStyle: "medium", timeStyle: "short", timeZone: zone }).replace(/ /g, " ");

/** "3h" from the shared clock (lib/format closesIn: one rounding rule, down). */
export function ClosesIn({ at }: { at: number | null | undefined }) {
  return <>{closesIn(at, useCloseNow(at))}</>;
}
/** "closes in 3h" / "Closed" from the shared clock. */
export function ClosesLine({ at, cap = false, start = false }: { at: number | null | undefined; cap?: boolean; start?: boolean }) {
  return <>{closesLine(at, useCloseNow(at), cap, start)}</>;
}

/** QA-A #34/#44/#67: "12 min ago" that keeps counting while the page stays open (a server-rendered age froze at the
 *  render time). Same clock as every other time on the page. */
export function Ago({ at }: { at: number | null | undefined }) {
  return <span data-ago="">{ago(at, useNow(30_000))}</span>;
}

/** Shows its children only while `at` (unix seconds) is still ahead (audit, Dec 12): a bet's button disappears the moment its card says
 *  "Closed", on a page left open or served from cache. No `at`: always shown. */
export function WhileOpen({ at, children }: { at: number | null | undefined; children: ReactNode }) {
  const now = useNow(15_000);
  return typeof at === "number" && Number.isFinite(at) && at * 1000 <= now ? null : <>{children}</>;
}

/** True once `at` (unix seconds) goes by while this is on screen. False for a time that had passed when it appeared: the server lists only open
 *  bets, so that is the phone's clock being ahead (or the demo's old data), and nothing is hidden for it. */
export function usePassedHere(at: number | null | undefined): boolean {
  const now = useNow(15_000);
  const [from, setFrom] = useState<number | null>(null);
  useEffect(() => setFrom(Date.now()), [at]);
  return from !== null && typeof at === "number" && at * 1000 > from && at * 1000 <= now;
}

/** The same by a count of seconds left when the page was made, so a wrong clock on the phone hides nothing. No `s`: always shown. */
export function WhileLeft({ s, children }: { s: number | undefined; children: ReactNode }) {
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    setPassed(false);
    if (s === undefined || s > 86_400) return;   // setTimeout can't hold a month; a day is longer than any page stays open
    const t = setTimeout(() => setPassed(true), Math.max(0, s) * 1000);
    return () => clearTimeout(t);
  }, [s]);
  return passed ? null : <>{children}</>;
}
