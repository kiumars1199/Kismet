// "Want a bigger payout?": the suggestion pays at least MIN_STEP times more, comes from the ranked Best bets list, and is null when nothing qualifies.
import { describe, expect, it } from "vitest";
import { buildStore, loadRaw } from "@/lib/data/store";
import { biggerPayout, MIN_STEP } from "@/lib/check/bigger";
import { paysOf } from "@/lib/filters/apply";
import { allRows } from "@/lib/topBets";

describe("biggerPayout", () => {
  it("every flagged bet: the suggestion is another bet, pays more, and carries the list's own numbers", async () => {
    const store = buildStore(await loadRaw());
    const rows = allRows(store, { view: "flags", verdicts: ["worth it"] });
    expect(rows.length).toBeGreaterThan(0);
    let found = 0;
    for (const r of rows.slice(0, 40)) {
      const b = biggerPayout(store, r.market.id, r.side.side_index as 0 | 1);
      if (!b) continue;
      found++;
      expect(b.id).not.toBe(r.market.id);
      expect(b.pays).toBeGreaterThanOrEqual(paysOf(r.side)! * MIN_STEP - 1e-9);
      const row = rows.find((x) => x.market.id === b.id && x.side.side_index === b.side_index)!;
      expect(row).toBeTruthy();
      expect(b.chance).toBe(row.side.win_prob);
      expect(b.price).toBe(row.side.ask);
    }
    expect(found).toBeGreaterThan(0);
  });
  it("an unknown market has no suggestion", async () => {
    expect(biggerPayout(buildStore(await loadRaw()), "no-such-market", 0)).toBeNull();
  });
});
