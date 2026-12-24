import { ME_RETRY_MS, loadMe, type MeResponse } from "@/lib/me";
import { fetchTwice } from "@/lib/ask";
import { SupabaseRepo } from "./supabase";

/** The signed-in user's rows. Lost on the way, the request is sent again and then ends, so the tries below go on (My bets said "loading" for good, Dec 24). */
export const openAccount = () => new SupabaseRepo("/api/data", undefined, (u, i) => fetchTwice(String(u), i)).load();

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Who this is and, when signed in, their saved rows. A failed request is asked again after ME_RETRY_MS (Dec 22: one hiccup left My list and My bets
 *  empty for the whole visit, and a star tapped then was kept in the browser, not the account). repo null: signed out, or accounts are off (me.auth). null: `live` says stop, or every try failed. */
export async function loadAccount(live: () => boolean, open: () => Promise<SupabaseRepo> = () => openAccount()): Promise<{ me: MeResponse; repo: SupabaseRepo | null } | null> {
  for (let attempt = 0; ; attempt++) {
    const me = await loadMe();
    if (!live()) return null;
    if (me && (!me.auth || !me.user)) return { me, repo: null };
    if (me) {
      const repo = await open().catch(() => null);
      if (!live()) return null;
      if (repo) return { me, repo };
    }
    if (attempt >= ME_RETRY_MS.length) return null;
    await wait(ME_RETRY_MS[attempt]!);
    if (!live()) return null;
  }
}
