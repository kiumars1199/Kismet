// Dec 25: people sent friends "Good-value bets, in plain words." The rules (docs/01) say no "value"; the front page says "most likely to win".
import { expect, it } from "vitest";
import { SORTS } from "@/components/screener/FilterBar";
import { INVITE_TEXT } from "@/lib/share/inviteText";
import { venueCopy } from "@/lib/venueCopy";

it("what a shared link and the sort say never calls a bet good value", () => {
  for (const t of [INVITE_TEXT, venueCopy(true).tagline, venueCopy(false).tagline, ...SORTS.map((s) => s.label)]) expect(t).not.toMatch(/value|edge/i);
});
