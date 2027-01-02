// GET /api/check/examples: up to three one-tap searches for the empty Check a bet page (lib/check/examples.ts). Public, the same for
// everyone on the same list; words only, no bet, price or chance. Rate-limited with the search it feeds ("suggest").
import { exampleWords } from "@/lib/check/examples";
import { getKalshiHomeStore, kalshiHomeOn } from "@/lib/data/kalshi-home";
import { withTier } from "@/lib/data/respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface CheckExamplesResponse { words: string[] }

const kept = new Map<string, string[]>();   // per list and scan: the words change only when the data does

export async function GET(req: Request): Promise<Response> {
  return withTier(req, "suggest", async (store, _tier, me) => {
    const ks = (await kalshiHomeOn(me)) ? await getKalshiHomeStore(store).catch(() => undefined) : undefined;
    const key = `${store.meta.scanned_at}:${ks ? ks.meta.scanned_at : "-"}`;
    let words = kept.get(key);
    if (!words) {
      words = exampleWords(store, ks);
      kept.clear();
      kept.set(key, words);
    }
    return Response.json({ words } satisfies CheckExamplesResponse, { headers: { "Cache-Control": "private, max-age=300" } });
  });
}
