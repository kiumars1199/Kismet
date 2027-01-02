// Dec 26: a Polymarket bet in the search lists said what it pays before the fee; its own page, its card and the Kalshi bets beside it say it after.
import { expect, it } from "vitest";
import { GET as find } from "@/app/api/check/search/route";
import { GET as suggest } from "@/app/api/suggest/route";
import { betQuote } from "@/lib/betFigures";
import { getStore } from "@/lib/data/store";

type Hit = { id: string; side_index: 0 | 1; pays: number | null };
it.each([["the header's search", suggest, "/api/suggest"], ["Check a bet", find, "/api/check/search"]] as const)("%s says what the bet's own page says it pays", async (_, GET, path) => {
  const store = await getStore();
  const hits: Hit[] = [];
  for (const q of ["will", "win", "vs", "temperature", "bitcoin"]) hits.push(...((await (await GET(new Request(`http://localhost${path}?q=${q}`))).json()).markets ?? []));
  expect(hits.length).toBeGreaterThan(0);
  let charged = 0;
  for (const h of hits) {
    const m = store.byId.get(h.id)!, s = m.sides[h.side_index]!, q = betQuote(m, s);
    expect(h.pays).toBe(q.pays);
    if (q.fee && h.pays! < 1 / q.ask!) charged++;
  }
  expect(charged).toBeGreaterThan(0);   // at least one of them has a fee, so the check means something
});
