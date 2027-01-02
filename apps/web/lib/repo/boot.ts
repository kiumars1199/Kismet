import { ME_RETRY_MS, loadMe, type MeResponse } from "@/lib/me";
import { fetchTwice } from "@/lib/ask";
import { takeEarly } from "@/lib/earlyAccount";
import { SupabaseRepo } from "./supabase";

/** The signed-in user's rows. A request lost on the way is sent again and then ends, so the tries below go on (My bets said "loading" for good, Dec 24). */
export const openAccount = () => new SupabaseRepo("/api/data", undefined, async (u, i) => (u === "/api/data" && i?.method === "GET" && await takeEarly(u)) || fetchTwice(String(u), i)).load();

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** No new try once this long has passed since the first one began. The tries below were counted, on the idea that a failure comes back at
 *  once: six of them end after 30 s. With the database down a failure takes 7 s to come back (the server has already asked it four times by
 *  then), so six took 73 s, all of it under "Loading your bets…" before the page said it could not load them (Dec 26). Failures that come
 *  back at once still get all six tries. */
export const GIVE_UP_AFTER_MS = 20_000;

/** The page was made for someone with a session (app/layout.tsx says so on <body>). */
const heldSession = () => typeof document !== "undefined" && document.body?.dataset.session === "in";

/** Who this is and, when signed in, their saved rows. A failed request is asked again after ME_RETRY_MS (Dec 22: one hiccup left My list and My bets
 *  empty for the whole visit, and a star tapped then was kept in the browser, not the account). repo null: signed out, or accounts are off (me.auth). null: `live` says stop, or every try failed. */
export async function loadAccount(live: () => boolean, open: () => Promise<SupabaseRepo> = () => openAccount()): Promise<{ me: MeResponse; repo: SupabaseRepo | null } | null> {
  const began = Date.now();
  // Asked for at the same time as "who is this", not after its answer: My bets, My list and every star waited for the two one after the other
  // (Dec 31). First try only, and only read once the answer says who it is.
  let early = heldSession() ? open().catch(() => null) : null;
  for (let attempt = 0; ; attempt++) {
    const me = await loadMe();
    if (!live()) return null;
    if (me && (!me.auth || !me.user)) return { me, repo: null };
    if (me) {
      const repo = await (early ?? open().catch(() => null));
      if (!live()) return null;
      if (repo) return { me, repo };
    }
    early = null;
    if (attempt >= ME_RETRY_MS.length || Date.now() - began >= GIVE_UP_AFTER_MS) return null;
    await wait(ME_RETRY_MS[attempt]!);
    if (!live()) return null;
  }
}
