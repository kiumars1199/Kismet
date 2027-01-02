"use client";
// Client copy of /api/me (session + plan). Display only: every gate is enforced again on the server.
import { useSyncExternalStore } from "react";
import type { Tier } from "@/lib/entitlements";
import type { Gated } from "@/lib/beta-list";
import { fetchTwice } from "@/lib/ask";
import { takeEarly } from "@/lib/earlyAccount";

export interface MeResponse {
  user: { id: string; email: string } | null;
  tier: Tier;
  status: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  trialed?: boolean;   // the account already had its free trial: the plan buttons say "Get Pro", not "Start trial"
  demo: boolean;
  auth: boolean;       // accounts configured
  billing: boolean;    // Stripe configured
  admin?: boolean;     // server-decided; shows the Admin link only
  beta?: boolean;      // admin or live comp grant: sees beta features (lib/beta.ts); routes check again
  nav?: Gated[];       // #17/#73: gated nav links (Combos, Kalshi) to show, decided on the server (lib/beta.ts navFeatures)
}

/** #17/#73: what the root layout already knows about a signed-in visitor, so the header renders signed in from the
 *  first HTML on every page instead of filling in when /api/me answers. */
export interface HeaderHint { signedIn: boolean; admin: boolean; nav: Gated[]; tier?: Tier }

/** The header's view: /api/me once it answers, else the layout's hint (null: unknown yet). */
export const headerView = (me: MeResponse | null, hint: HeaderHint | null | undefined): HeaderHint | null =>
  me ? { signedIn: !!me.user, admin: !!me.admin, nav: me.nav ?? [] } : hint ?? null;

let me: MeResponse | null = null;
let inflight: Promise<MeResponse | null> | null = null;
const listeners = new Set<() => void>();

/** QA-A #13/#40: waits before each retry of a failed /api/me (a cold start or a Supabase hiccup answers 5xx). Until
 *  one answers the plan stays unknown, so paid-only upsells stay hidden instead of guessing "free" for good. */
export const ME_RETRY_MS = [1_000, 2_000, 4_000, 8_000, 15_000];
let retryTimer: ReturnType<typeof setTimeout> | null = null;

export function loadMe(force = false, attempt = 0): Promise<MeResponse | null> {
  if (!force && (me || inflight)) return inflight ?? Promise.resolve(me);
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  // a request lost on the way left the plan unknown for the whole visit: no retry came, since nothing had failed (Dec 24)
  inflight = (force ? Promise.resolve(null) : takeEarly("/api/me")).then((r) => r ?? fetchTwice("/api/me", { cache: "no-store" }))
    .then((r) => (r.ok ? (r.json() as Promise<MeResponse>) : null))
    .catch(() => null)
    .then((v) => {
      inflight = null;
      if (v) { me = v; listeners.forEach((f) => f()); }
      else if (!me && attempt < ME_RETRY_MS.length) retryTimer = setTimeout(() => { retryTimer = null; void loadMe(false, attempt + 1); }, ME_RETRY_MS[attempt]);
      return v;
    });
  return inflight;
}

/** Someone comes back to a page left open: is it still made for them? Upgraded (or signed out, or in as someone else) on another device or tab
 *  meanwhile, the page kept its old locks, or its "Log in", until a reload (Dec 25). true: the account or the plan is another one now. No answer
 *  says nothing. */
export async function meChanged(): Promise<boolean> {
  const was = me;
  const now = was && (await loadMe(true));
  return !!was && !!now && (now.tier !== was.tier || now.user?.id !== was.user?.id);
}

/** Tests only: forget the cached answer and any pending retry. */
export function _resetMe() {
  me = null; inflight = null;
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
}

const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

/** null until /api/me has answered. */
export function useMe(): MeResponse | null {
  return useSyncExternalStore(subscribe, () => me, () => null);
}

export const currentMe = () => me;
